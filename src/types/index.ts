export type Platform = 'taobao' | 'jd' | 'pdd' | 'tmall' | 'douyin' | 'xiaohongshu';

export type Language = 'zh-CN' | 'zh-TW' | 'en' | 'ja' | 'unknown';

export type SentimentPolarity = 'positive' | 'negative' | 'neutral';

export type ReviewTag = 'ad' | 'fake' | 'duplicate' | 'normal';

export type AlertLevel = 'info' | 'warning' | 'critical';

export type AlertType = 'negative_surge' | 'new_negative_topic' | 'aspect_deterioration';

export type TicketStatus = 'pending' | 'assigned' | 'processing' | 'resolved' | 'closed';

export interface RawReview {
  id: string;
  platform: Platform;
  productId: string;
  productName: string;
  productVersion?: string;
  productBatch?: string;
  userId: string;
  userName?: string;
  rating: number;
  content: string;
  title?: string;
  images?: string[];
  createdAt: string;
  updatedAt?: string;
  likes?: number;
  replies?: number;
  orderInfo?: {
    orderId?: string;
    purchaseTime?: string;
    sku?: string;
  };
  metadata?: Record<string, any>;
}

export interface CleanedReview extends RawReview {
  cleanContent: string;
  language: Language;
  normalizedContent: string;
  tags: ReviewTag[];
  isSpam: boolean;
  isDuplicate: boolean;
  deduplicateKey?: string;
  cleanedAt: string;
}

export interface AspectHit {
  aspect: string;
  displayName: string;
  polarity: SentimentPolarity;
  intensity: number;
  keyword: string;
  snippet: string;
  startIndex: number;
  endIndex: number;
  confidence: number;
}

export interface AspectSentimentResult {
  reviewId: string;
  overallSentiment: SentimentPolarity;
  overallIntensity: number;
  overallConfidence: number;
  aspects: AspectHit[];
}

export interface TopicCluster {
  id: string;
  name: string;
  keywords: string[];
  reviewIds: string[];
  size: number;
  sentiment: SentimentPolarity;
  avgIntensity: number;
  isHot: boolean;
  isEmerging: boolean;
  createdAt: string;
}

export interface WordCloudItem {
  word: string;
  weight: number;
  sentiment?: SentimentPolarity;
}

export interface SentimentTrendPoint {
  date: string;
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  positiveRate: number;
  negativeRate: number;
  avgRating: number;
}

export interface AspectTrendPoint {
  date: string;
  aspect: string;
  positive: number;
  negative: number;
  neutral: number;
  positiveRate: number;
  negativeRate: number;
}

export interface NegativeReason {
  reason: string;
  aspect: string;
  count: number;
  percentage: number;
  exampleReviewIds: string[];
}

export interface CompetitorCompareItem {
  productId: string;
  productName: string;
  totalReviews: number;
  avgRating: number;
  positiveRate: number;
  negativeRate: number;
  aspectScores: Record<string, number>;
}

export interface VersionCompareResult {
  versionA: string;
  versionB: string;
  overallDiff: number;
  aspectDiffs: Record<string, {
    scoreA: number;
    scoreB: number;
    diff: number;
    isRegression: boolean;
  }>;
  regressionAspects: string[];
}

export interface Alert {
  id: string;
  type: AlertType;
  level: AlertLevel;
  title: string;
  description: string;
  metric?: string;
  currentValue?: number;
  threshold?: number;
  trend?: 'up' | 'down' | 'stable';
  affectedAspects?: string[];
  affectedTopics?: string[];
  reviewIds?: string[];
  createdAt: string;
  acknowledged: boolean;
}

export interface RectificationTicket {
  id: string;
  reviewIds: string[];
  aspect?: string;
  topic?: string;
  title: string;
  description: string;
  assignee?: string;
  status: TicketStatus;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  improvementMeasures?: string;
  improvementEffect?: {
    beforePositiveRate: number;
    afterPositiveRate: number;
    improvement: number;
  };
  comments?: {
    user: string;
    content: string;
    time: string;
  }[];
}

export interface VOCReport {
  id: string;
  title: string;
  type: 'weekly' | 'monthly' | 'custom' | 'alert';
  productIds: string[];
  startDate: string;
  endDate: string;
  generatedAt: string;
  summary: {
    totalReviews: number;
    avgRating: number;
    positiveRate: number;
    negativeRate: number;
    trend: 'up' | 'down' | 'stable';
  };
  topAspects: {
    aspect: string;
    positiveRate: number;
    negativeRate: number;
    trend: 'up' | 'down' | 'stable';
  }[];
  topNegativeReasons: NegativeReason[];
  hotTopics: TopicCluster[];
  improvementSuggestions: string[];
  alerts: Alert[];
}

export interface AspectDictionary {
  id: string;
  name: string;
  displayName: string;
  category: string;
  keywords: {
    word: string;
    weight: number;
    synonyms?: string[];
  }[];
  positiveWords: string[];
  negativeWords: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModelConfig {
  id: string;
  name: string;
  type: 'sentiment' | 'aspect' | 'topic' | 'language';
  provider: 'builtin' | 'external';
  endpoint?: string;
  apiKey?: string;
  params: Record<string, any>;
  enabled: boolean;
  priority: number;
}

export interface DataSource {
  id: string;
  name: string;
  type: Platform | 'csv' | 'excel' | 'api';
  config: Record<string, any>;
  enabled: boolean;
  lastSyncAt?: string;
}
