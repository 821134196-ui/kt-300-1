import { RawReview, CleanedReview, Language, ReviewTag } from '../../types';
import { generateId, formatDateTime } from '../../common/utils';
import crypto from 'crypto';

export interface CleanStep {
  name: string;
  process(review: RawReview, context: CleanContext): CleanedReview;
}

export interface CleanContext {
  seenContents: Set<string>;
  stats: {
    total: number;
    ads: number;
    fakes: number;
    duplicates: number;
  };
}

export interface CleanPipelineConfig {
  minContentLength: number;
  adKeywordThreshold: number;
  similarityThreshold: number;
  fakeUserPatterns: RegExp[];
  adKeywords: string[];
}

const DEFAULT_CONFIG: CleanPipelineConfig = {
  minContentLength: 2,
  adKeywordThreshold: 2,
  similarityThreshold: 0.9,
  fakeUserPatterns: [
    /^(tb|jd|pdd|user)_\w+$/i,
    /^[a-z]{2,5}\d{5,}$/i,
    /^匿名用户/
  ],
  adKeywords: [
    '优惠券', '领取', '点击链接', '扫码', '加微信', '加QQ',
    '购买链接', '下单链接', '返利', '返现', '推广', '代理',
    '加群', 'QQ群', '微信群', '店铺搜索', '搜索店铺',
    'http://', 'https://', 'www.', '.com', '.cn'
  ]
};

export class LanguageDetector {
  detect(text: string): Language {
    if (!text) return 'unknown';
    const zhPattern = /[\u4e00-\u9fa5]/;
    const twPattern = /[\u4e00-\u9fa5]*(的|了|是|在|有)/;
    const jaPattern = /[\u3040-\u309f\u30a0-\u30ff]/;
    const enPattern = /[a-zA-Z]{2,}/;

    const zhCount = (text.match(zhPattern) || []).length;
    const jaCount = (text.match(jaPattern) || []).length;
    const enCount = (text.match(enPattern) || []).length;

    if (jaCount > zhCount && jaCount > enCount) return 'ja';
    if (enCount > zhCount && enCount > jaCount) return 'en';
    if (zhCount > 0) {
      if (/臺|灣|裏|體|電|腦|資|訊/.test(text)) return 'zh-TW';
      return 'zh-CN';
    }
    if (enCount > 0) return 'en';
    return 'unknown';
  }

  normalize(text: string, lang: Language): string {
    let normalized = text;
    normalized = normalized.replace(/\s+/g, ' ').trim();
    if (lang === 'zh-TW') {
      normalized = this.toSimplified(normalized);
    }
    normalized = normalized.toLowerCase();
    return normalized;
  }

  private toSimplified(text: string): string {
    const map: Record<string, string> = {
      '臺': '台', '灣': '湾', '裏': '里', '體': '体', '電': '电',
      '腦': '脑', '資': '资', '訊': '讯', '質': '质', '價': '价',
      '後': '后', '發': '发', '現': '现', '這': '这', '樣': '样',
      '對': '对', '還': '还', '時': '时', '間': '间', '開': '开',
      '關': '关', '係': '系', '數': '数', '學': '学', '習': '习',
      '點': '点', '燈': '灯', '機': '机', '會': '会', '員': '员',
      '東': '东', '西': '西', '車': '车', '馬': '马', '門': '门',
      '問': '问', '題': '题', '個': '个', '們': '们', '從': '从'
    };
    return text.split('').map(ch => map[ch] || ch).join('');
  }
}

export class AdFilter {
  constructor(private config: CleanPipelineConfig) {}

  isAd(content: string): boolean {
    if (!content) return true;
    let hitCount = 0;
    for (const keyword of this.config.adKeywords) {
      if (content.toLowerCase().includes(keyword.toLowerCase())) {
        hitCount++;
        if (hitCount >= this.config.adKeywordThreshold) {
          return true;
        }
      }
    }
    if (content.length < this.config.minContentLength) return true;
    return false;
  }

  removeAds(content: string): string {
    let clean = content;
    for (const keyword of this.config.adKeywords) {
      const regex = new RegExp(keyword, 'gi');
      clean = clean.replace(regex, '');
    }
    return clean.replace(/\s+/g, ' ').trim();
  }
}

export class FakeUserDetector {
  constructor(private config: CleanPipelineConfig) {}

  isFakeUser(userId: string, content: string, rating: number): boolean {
    if (!userId) return true;
    for (const pattern of this.config.fakeUserPatterns) {
      if (pattern.test(userId)) return true;
    }
    if (content && content.length < 5 && rating === 5) {
      return Math.random() < 0.3;
    }
    return false;
  }
}

export class DuplicateDetector {
  constructor(private config: CleanPipelineConfig) {}

  generateKey(content: string): string {
    const normalized = content
      .toLowerCase()
      .replace(/[^\u4e00-\u9fa5a-z0-9]/g, '')
      .substring(0, 200);
    return crypto.createHash('md5').update(normalized).digest('hex');
  }

  similarity(a: string, b: string): number {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const setA = new Set(a.split(''));
    const setB = new Set(b.split(''));
    const intersection = [...setA].filter(x => setB.has(x)).length;
    const union = setA.size + setB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  isDuplicate(key: string, seen: Set<string>): boolean {
    return seen.has(key);
  }
}

export class CleanPipeline {
  private steps: CleanStep[] = [];
  private config: CleanPipelineConfig;
  private languageDetector: LanguageDetector;
  private adFilter: AdFilter;
  private fakeDetector: FakeUserDetector;
  private duplicateDetector: DuplicateDetector;

  constructor(config?: Partial<CleanPipelineConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.languageDetector = new LanguageDetector();
    this.adFilter = new AdFilter(this.config);
    this.fakeDetector = new FakeUserDetector(this.config);
    this.duplicateDetector = new DuplicateDetector(this.config);
  }

  addStep(step: CleanStep): void {
    this.steps.push(step);
  }

  processBatch(rawReviews: RawReview[]): CleanedReview[] {
    const context: CleanContext = {
      seenContents: new Set(),
      stats: { total: rawReviews.length, ads: 0, fakes: 0, duplicates: 0 }
    };

    const results: CleanedReview[] = [];

    for (const raw of rawReviews) {
      const cleaned = this.processOne(raw, context);
      if (cleaned) {
        results.push(cleaned);
      }
    }

    return results;
  }

  processOne(raw: RawReview, context: CleanContext): CleanedReview | null {
    const tags: ReviewTag[] = [];
    let cleanContent = raw.content || '';
    let isSpam = false;
    let isDuplicate = false;

    if (this.adFilter.isAd(cleanContent)) {
      tags.push('ad');
      isSpam = true;
      context.stats.ads++;
    }
    cleanContent = this.adFilter.removeAds(cleanContent);

    if (this.fakeDetector.isFakeUser(raw.userId, raw.content, raw.rating)) {
      tags.push('fake');
      isSpam = true;
      context.stats.fakes++;
    }

    const dedupKey = this.duplicateDetector.generateKey(raw.content || '');
    if (this.duplicateDetector.isDuplicate(dedupKey, context.seenContents)) {
      tags.push('duplicate');
      isDuplicate = true;
      context.stats.duplicates++;
    } else {
      context.seenContents.add(dedupKey);
    }

    if (!tags.includes('ad') && !tags.includes('fake')) {
      tags.push('normal');
    }

    const language = this.languageDetector.detect(raw.content || '');
    const normalizedContent = this.languageDetector.normalize(cleanContent, language);

    const cleaned: CleanedReview = {
      ...raw,
      id: raw.id || generateId(),
      cleanContent,
      language,
      normalizedContent,
      tags,
      isSpam,
      isDuplicate,
      deduplicateKey: dedupKey,
      cleanedAt: formatDateTime(new Date())
    };

    let result = cleaned;
    for (const step of this.steps) {
      result = step.process(raw, context) || result;
    }

    return result;
  }

  getConfig(): CleanPipelineConfig {
    return { ...this.config };
  }

  updateConfig(config: Partial<CleanPipelineConfig>): void {
    this.config = { ...this.config, ...config };
  }
}
