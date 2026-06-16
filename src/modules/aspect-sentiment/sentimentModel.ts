import {
  CleanedReview, AspectSentimentResult, AspectHit, SentimentPolarity,
  ModelConfig
} from '../../types';
import { aspectDictionaryManager } from './dictionary';
import { clamp, round } from '../../common/utils';
import { store } from '../../common/store';

export interface SentimentModel {
  id: string;
  name: string;
  analyze(review: CleanedReview): AspectSentimentResult;
  analyzeBatch(reviews: CleanedReview[]): AspectSentimentResult[];
}

export interface ModelRegistry {
  register(model: SentimentModel): void;
  get(id: string): SentimentModel | undefined;
  list(): SentimentModel[];
  getDefault(): SentimentModel;
}

export class DictionaryBasedSentimentModel implements SentimentModel {
  id = 'dictionary-sentiment-v1';
  name = '词典规则情感模型';

  analyze(review: CleanedReview): AspectSentimentResult {
    const content = review.normalizedContent || review.cleanContent || '';
    const aspects: AspectHit[] = [];
    const dictionaries = aspectDictionaryManager.list();

    for (const dict of dictionaries) {
      const hits = this.matchAspect(content, dict, review.cleanContent || '');
      aspects.push(...hits);
    }

    const { overallSentiment, overallIntensity, overallConfidence } = this.calculateOverall(
      aspects, review.rating
    );

    return {
      reviewId: review.id,
      overallSentiment,
      overallIntensity,
      overallConfidence,
      aspects
    };
  }

  analyzeBatch(reviews: CleanedReview[]): AspectSentimentResult[] {
    return reviews.map(r => this.analyze(r));
  }

  private matchAspect(content: string, dict: any, originalContent: string): AspectHit[] {
    const hits: AspectHit[] = [];
    const allKeywords: string[] = [];

    for (const kw of dict.keywords) {
      allKeywords.push(kw.word.toLowerCase());
      if (kw.synonyms) {
        for (const syn of kw.synonyms) {
          allKeywords.push(syn.toLowerCase());
        }
      }
    }

    for (const keyword of allKeywords) {
      const idx = content.indexOf(keyword);
      if (idx >= 0) {
        const { polarity, intensity, confidence } = this.determineSentiment(
          content, idx, keyword.length, dict
        );

        const snippetStart = Math.max(0, idx - 10);
        const snippetEnd = Math.min(originalContent.length, idx + keyword.length + 10);

        hits.push({
          aspect: dict.name,
          displayName: dict.displayName,
          polarity,
          intensity,
          keyword,
          snippet: originalContent.substring(snippetStart, snippetEnd),
          startIndex: idx,
          endIndex: idx + keyword.length,
          confidence
        });
        break;
      }
    }

    return hits;
  }

  private determineSentiment(
    content: string, keywordIdx: number, keywordLen: number, dict: any
  ): { polarity: SentimentPolarity; intensity: number; confidence: number } {
    const windowStart = Math.max(0, keywordIdx - 15);
    const windowEnd = Math.min(content.length, keywordIdx + keywordLen + 15);
    const context = content.substring(windowStart, windowEnd);

    let positiveHits = 0;
    let negativeHits = 0;

    for (const word of dict.positiveWords) {
      if (context.includes(word.toLowerCase())) {
        positiveHits++;
      }
    }

    for (const word of dict.negativeWords) {
      if (context.includes(word.toLowerCase())) {
        negativeHits++;
      }
    }

    const negations = ['不', '没', '无', '非', '未', '莫', '别'];
    const beforeKeyword = content.substring(Math.max(0, keywordIdx - 5), keywordIdx);
    let hasNegation = false;
    for (const neg of negations) {
      if (beforeKeyword.includes(neg)) {
        hasNegation = true;
        break;
      }
    }

    let polarity: SentimentPolarity = 'neutral';
    let intensity = 0.5;
    let confidence = 0.5;

    const diff = positiveHits - negativeHits;

    if (hasNegation) {
      if (diff > 0) {
        polarity = 'negative';
        intensity = clamp(0.5 + negativeHits * 0.1, 0, 1);
      } else if (diff < 0) {
        polarity = 'positive';
        intensity = clamp(0.5 + positiveHits * 0.1, 0, 1);
      }
    } else {
      if (diff > 0) {
        polarity = 'positive';
        intensity = clamp(0.5 + diff * 0.1, 0, 1);
      } else if (diff < 0) {
        polarity = 'negative';
        intensity = clamp(0.5 + Math.abs(diff) * 0.1, 0, 1);
      }
    }

    const totalHits = positiveHits + negativeHits;
    if (totalHits > 0) {
      confidence = clamp(0.5 + totalHits * 0.15, 0, 1);
    }

    return { polarity, intensity: round(intensity, 2), confidence: round(confidence, 2) };
  }

  private calculateOverall(
    aspects: AspectHit[], rating: number
  ): { overallSentiment: SentimentPolarity; overallIntensity: number; overallConfidence: number } {
    if (aspects.length === 0) {
      if (rating >= 4) return { overallSentiment: 'positive', overallIntensity: 0.6, overallConfidence: 0.4 };
      if (rating <= 2) return { overallSentiment: 'negative', overallIntensity: 0.6, overallConfidence: 0.4 };
      return { overallSentiment: 'neutral', overallIntensity: 0.5, overallConfidence: 0.3 };
    }

    let positiveScore = 0;
    let negativeScore = 0;
    let totalConfidence = 0;

    for (const hit of aspects) {
      totalConfidence += hit.confidence;
      if (hit.polarity === 'positive') {
        positiveScore += hit.intensity * hit.confidence;
      } else if (hit.polarity === 'negative') {
        negativeScore += hit.intensity * hit.confidence;
      }
    }

    const avgConfidence = totalConfidence / aspects.length;
    const ratingFactor = rating >= 4 ? 0.15 : rating <= 2 ? -0.15 : 0;
    const netScore = (positiveScore - negativeScore) + ratingFactor;

    if (netScore > 0.1) {
      return {
        overallSentiment: 'positive',
        overallIntensity: round(clamp(0.5 + netScore / aspects.length, 0, 1), 2),
        overallConfidence: round(clamp(avgConfidence + 0.1, 0, 1), 2)
      };
    } else if (netScore < -0.1) {
      return {
        overallSentiment: 'negative',
        overallIntensity: round(clamp(0.5 + Math.abs(netScore) / aspects.length, 0, 1), 2),
        overallConfidence: round(clamp(avgConfidence + 0.1, 0, 1), 2)
      };
    }

    return {
      overallSentiment: 'neutral',
      overallIntensity: 0.5,
      overallConfidence: round(clamp(avgConfidence, 0, 1), 2)
    };
  }
}

export class ExternalSentimentModel implements SentimentModel {
  id: string;
  name: string;
  private config: ModelConfig;

  constructor(config: ModelConfig) {
    this.id = config.id;
    this.name = config.name;
    this.config = config;
  }

  analyze(review: CleanedReview): AspectSentimentResult {
    return new DictionaryBasedSentimentModel().analyze(review);
  }

  analyzeBatch(reviews: CleanedReview[]): AspectSentimentResult[] {
    return reviews.map(r => this.analyze(r));
  }
}

export class SentimentModelRegistry implements ModelRegistry {
  private models: Map<string, SentimentModel> = new Map();
  private defaultModelId: string;

  constructor() {
    const defaultModel = new DictionaryBasedSentimentModel();
    this.register(defaultModel);
    this.defaultModelId = defaultModel.id;
  }

  register(model: SentimentModel): void {
    this.models.set(model.id, model);
  }

  get(id: string): SentimentModel | undefined {
    return this.models.get(id);
  }

  list(): SentimentModel[] {
    return Array.from(this.models.values());
  }

  getDefault(): SentimentModel {
    const model = this.models.get(this.defaultModelId);
    if (!model) throw new Error('Default sentiment model not found');
    return model;
  }

  setDefault(id: string): boolean {
    if (this.models.has(id)) {
      this.defaultModelId = id;
      return true;
    }
    return false;
  }

  loadFromConfigs(configs: ModelConfig[]): void {
    for (const config of configs) {
      if (config.enabled && config.type === 'sentiment' && config.provider === 'external') {
        this.register(new ExternalSentimentModel(config));
      }
    }
  }
}

export const sentimentModelRegistry = new SentimentModelRegistry();

export class AspectSentimentAnalyzer {
  analyze(reviews: CleanedReview[], modelId?: string): AspectSentimentResult[] {
    const model = modelId
      ? sentimentModelRegistry.get(modelId) || sentimentModelRegistry.getDefault()
      : sentimentModelRegistry.getDefault();

    const results = model.analyzeBatch(reviews);
    for (const result of results) {
      store.upsert(store.aspectResults as any[], result, 'reviewId' as keyof any);
    }
    return results;
  }

  analyzeOne(review: CleanedReview, modelId?: string): AspectSentimentResult {
    const model = modelId
      ? sentimentModelRegistry.get(modelId) || sentimentModelRegistry.getDefault()
      : sentimentModelRegistry.getDefault();

    const result = model.analyze(review);
    store.upsert(store.aspectResults as any[], result, 'reviewId' as keyof any);
    return result;
  }
}

export const aspectSentimentAnalyzer = new AspectSentimentAnalyzer();
