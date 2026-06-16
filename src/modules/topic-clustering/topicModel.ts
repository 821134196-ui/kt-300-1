import {
  CleanedReview, TopicCluster, WordCloudItem, SentimentPolarity,
  AspectSentimentResult
} from '../../types';
import { store } from '../../common/store';
import { generateId, formatDateTime, groupBy, topN } from '../../common/utils';

export interface TopicModel {
  id: string;
  name: string;
  cluster(reviews: CleanedReview[], aspectResults: AspectSentimentResult[]): TopicCluster[];
}

const STOP_WORDS = new Set([
  '的', '了', '是', '在', '有', '和', '就', '不', '人', '都', '一', '一个',
  '上', '也', '很', '到', '说', '要', '去', '你', '会', '着', '没有', '看',
  '好', '自己', '这', '那', '他', '她', '它', '但', '而', '或', '与', '及',
  '等', '还', '又', '被', '让', '把', '从', '对', '为', '以', '及', '其',
  '这个', '那个', '什么', '怎么', '就是', '可以', '已经', '因为', '所以',
  '但是', '然后', '还是', '如果', '现在', '这样', '那样', '非常', '比较',
  '感觉', '觉得', '东西', '真的', '确实', '其实', '不过', '只是', '而且',
  '用', '买', '收到', '知道', '应该', '还有', '挺', '再', '能', '会',
  '吗', '呢', '吧', '啊', '哦', '哈', '呀', '嘛', '喽'
]);

export class KeywordExtractor {
  extract(text: string, topK: number = 20): { word: string; weight: number }[] {
    if (!text) return [];

    const wordFreq: Record<string, number> = {};
    const segments = this.segment(text);

    for (const word of segments) {
      if (STOP_WORDS.has(word) || word.length < 2) continue;
      wordFreq[word] = (wordFreq[word] || 0) + 1;
    }

    const total = Object.values(wordFreq).reduce((a, b) => a + b, 0);
    const scored = Object.entries(wordFreq).map(([word, freq]) => ({
      word,
      weight: freq / total
    }));

    return scored.sort((a, b) => b.weight - a.weight).slice(0, topK);
  }

  private segment(text: string): string[] {
    const result: string[] = [];
    const zhPattern = /[\u4e00-\u9fa5]+/g;
    const enPattern = /[a-zA-Z]+/g;

    const zhMatches = text.match(zhPattern) || [];
    for (const match of zhMatches) {
      for (let len = 2; len <= Math.min(4, match.length); len++) {
        for (let i = 0; i <= match.length - len; i++) {
          result.push(match.substring(i, i + len));
        }
      }
    }

    const enMatches = text.match(enPattern) || [];
    for (const match of enMatches) {
      if (match.length >= 2) {
        result.push(match.toLowerCase());
      }
    }

    return result;
  }
}

export class WordCloudGenerator {
  private extractor = new KeywordExtractor();

  generate(reviews: CleanedReview[], topK: number = 100): WordCloudItem[] {
    const allText = reviews
      .filter(r => !r.isSpam && !r.isDuplicate)
      .map(r => r.normalizedContent || r.cleanContent)
      .join(' ');

    const keywords = this.extractor.extract(allText, topK);
    const maxWeight = Math.max(...keywords.map(k => k.weight), 0.001);

    return keywords.map(k => ({
      word: k.word,
      weight: Math.round((k.weight / maxWeight) * 100)
    }));
  }

  generateBySentiment(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[]
  ): { positive: WordCloudItem[]; negative: WordCloudItem[]; neutral: WordCloudItem[] } {
    const reviewMap = new Map(aspectResults.map(a => [a.reviewId, a]));

    const positiveReviews = reviews.filter(r => {
      const ar = reviewMap.get(r.id);
      return ar?.overallSentiment === 'positive';
    });

    const negativeReviews = reviews.filter(r => {
      const ar = reviewMap.get(r.id);
      return ar?.overallSentiment === 'negative';
    });

    const neutralReviews = reviews.filter(r => {
      const ar = reviewMap.get(r.id);
      return ar?.overallSentiment === 'neutral';
    });

    return {
      positive: this.generate(positiveReviews, 50),
      negative: this.generate(negativeReviews, 50),
      neutral: this.generate(neutralReviews, 30)
    };
  }
}

export class SimpleTopicCluster implements TopicModel {
  id = 'simple-topic-cluster-v1';
  name = '关键词相似度聚类模型';

  private extractor = new KeywordExtractor();

  cluster(reviews: CleanedReview[], aspectResults: AspectSentimentResult[]): TopicCluster[] {
    const validReviews = reviews.filter(r => !r.isSpam && !r.isDuplicate);
    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));

    const reviewKeywords = validReviews.map(review => {
      const text = review.normalizedContent || review.cleanContent;
      const keywords = this.extractor.extract(text, 10);
      return { review, keywords: keywords.map(k => k.word) };
    });

    const clusters: {
      id: string;
      name: string;
      keywords: string[];
      reviews: CleanedReview[];
      sentiments: SentimentPolarity[];
      intensities: number[];
      createdAt: string;
    }[] = [];

    for (const { review, keywords } of reviewKeywords) {
      if (keywords.length === 0) continue;

      let bestCluster: typeof clusters[0] | null = null;
      let bestScore = 0;

      for (const cluster of clusters) {
        const overlap = cluster.keywords.filter(k => keywords.includes(k)).length;
        const score = overlap / Math.max(cluster.keywords.length, keywords.length);
        if (score > bestScore && score >= 0.2) {
          bestScore = score;
          bestCluster = cluster;
        }
      }

      const ar = resultMap.get(review.id);

      if (bestCluster) {
        bestCluster.reviews.push(review);
        if (ar) {
          bestCluster.sentiments.push(ar.overallSentiment);
          bestCluster.intensities.push(ar.overallIntensity);
        }
        for (const kw of keywords) {
          if (!bestCluster.keywords.includes(kw) && bestCluster.keywords.length < 10) {
            bestCluster.keywords.push(kw);
          }
        }
      } else {
        clusters.push({
          id: generateId(),
          name: keywords[0] || '其他',
          keywords: keywords.slice(0, 10),
          reviews: [review],
          sentiments: ar ? [ar.overallSentiment] : [],
          intensities: ar ? [ar.overallIntensity] : [],
          createdAt: formatDateTime(new Date())
        });
      }
    }

    const result: TopicCluster[] = clusters
      .filter(c => c.reviews.length >= 2)
      .map(c => {
        const posCount = c.sentiments.filter(s => s === 'positive').length;
        const negCount = c.sentiments.filter(s => s === 'negative').length;
        const avgIntensity = c.intensities.length > 0
          ? c.intensities.reduce((a, b) => a + b, 0) / c.intensities.length
          : 0.5;

        let sentiment: SentimentPolarity = 'neutral';
        if (posCount > negCount * 1.5) sentiment = 'positive';
        else if (negCount > posCount * 1.5) sentiment = 'negative';

        return {
          id: c.id,
          name: this.generateClusterName(c.keywords, sentiment),
          keywords: c.keywords,
          reviewIds: c.reviews.map(r => r.id),
          size: c.reviews.length,
          sentiment,
          avgIntensity: Math.round(avgIntensity * 100) / 100,
          isHot: c.reviews.length >= 10,
          isEmerging: false,
          createdAt: c.createdAt
        };
      });

    return result.sort((a, b) => b.size - a.size);
  }

  private generateClusterName(keywords: string[], sentiment: SentimentPolarity): string {
    const prefix = sentiment === 'positive' ? '好评-' : sentiment === 'negative' ? '差评-' : '';
    return prefix + (keywords.slice(0, 2).join('+') || '综合话题');
  }
}

export class EmergingTopicDetector {
  detect(
    currentClusters: TopicCluster[],
    historicalClusters: TopicCluster[],
    threshold: number = 0.5
  ): TopicCluster[] {
    const historicalKeywords = new Set(
      historicalClusters.flatMap(c => c.keywords)
    );

    return currentClusters.map(cluster => {
      const newKeywords = cluster.keywords.filter(k => !historicalKeywords.has(k));
      const isEmerging = newKeywords.length >= 2 ||
        (newKeywords.length >= 1 && cluster.size >= 5);

      return {
        ...cluster,
        isEmerging,
        keywords: isEmerging
          ? [...new Set([...newKeywords, ...cluster.keywords.slice(0, 5)])]
          : cluster.keywords
      };
    }).filter(c => c.isEmerging);
  }
}

export class TopicModelRegistry {
  private models: Map<string, TopicModel> = new Map();
  private defaultModelId: string;

  constructor() {
    const defaultModel = new SimpleTopicCluster();
    this.register(defaultModel);
    this.defaultModelId = defaultModel.id;
  }

  register(model: TopicModel): void {
    this.models.set(model.id, model);
  }

  get(id: string): TopicModel | undefined {
    return this.models.get(id);
  }

  list(): TopicModel[] {
    return Array.from(this.models.values());
  }

  getDefault(): TopicModel {
    const model = this.models.get(this.defaultModelId);
    if (!model) throw new Error('Default topic model not found');
    return model;
  }
}

export const topicModelRegistry = new TopicModelRegistry();

export class TopicClusteringService {
  private wordCloud = new WordCloudGenerator();
  private emergingDetector = new EmergingTopicDetector();

  cluster(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    modelId?: string
  ): TopicCluster[] {
    const model = modelId
      ? topicModelRegistry.get(modelId) || topicModelRegistry.getDefault()
      : topicModelRegistry.getDefault();

    const clusters = model.cluster(reviews, aspectResults);
    for (const cluster of clusters) {
      store.upsert(store.topicClusters, cluster);
    }
    return clusters;
  }

  generateWordCloud(reviews: CleanedReview[], topK?: number): WordCloudItem[] {
    return this.wordCloud.generate(reviews, topK);
  }

  generateWordCloudBySentiment(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[]
  ) {
    return this.wordCloud.generateBySentiment(reviews, aspectResults);
  }

  detectEmergingTopics(
    currentClusters: TopicCluster[],
    historicalClusters: TopicCluster[]
  ): TopicCluster[] {
    return this.emergingDetector.detect(currentClusters, historicalClusters);
  }

  getHotTopics(clusters: TopicCluster[], limit: number = 10): TopicCluster[] {
    return topN(clusters, limit, (c: TopicCluster) => c.size * (c.sentiment === 'negative' ? 1.5 : 1));
  }

  getClusters(): TopicCluster[] {
    return store.topicClusters;
  }

  getCluster(id: string): TopicCluster | undefined {
    return store.topicClusters.find(c => c.id === id);
  }
}

export const topicClusteringService = new TopicClusteringService();
