import {
  RawReview, CleanedReview, AspectSentimentResult, TopicCluster, Alert,
  RectificationTicket, VOCReport, AspectDictionary, ModelConfig, DataSource
} from '../types';

export class InMemoryStore {
  private static instance: InMemoryStore;

  rawReviews: RawReview[] = [];
  cleanedReviews: CleanedReview[] = [];
  aspectResults: AspectSentimentResult[] = [];
  topicClusters: TopicCluster[] = [];
  alerts: Alert[] = [];
  tickets: RectificationTicket[] = [];
  reports: VOCReport[] = [];
  aspectDictionaries: AspectDictionary[] = [];
  modelConfigs: ModelConfig[] = [];
  dataSources: DataSource[] = [];

  private constructor() {}

  static getInstance(): InMemoryStore {
    if (!InMemoryStore.instance) {
      InMemoryStore.instance = new InMemoryStore();
    }
    return InMemoryStore.instance;
  }

  findReviewById(id: string): CleanedReview | undefined {
    return this.cleanedReviews.find(r => r.id === id);
  }

  findReviewsByProduct(productId: string): CleanedReview[] {
    return this.cleanedReviews.filter(r => r.productId === productId);
  }

  findReviewsByDateRange(start: string, end: string): CleanedReview[] {
    return this.cleanedReviews.filter(r => r.createdAt >= start && r.createdAt <= end + 'T23:59:59');
  }

  findAspectResult(reviewId: string): AspectSentimentResult | undefined {
    return this.aspectResults.find(a => a.reviewId === reviewId);
  }

  upsert<T extends { id?: string }>(collection: T[], item: T, idKey: keyof T = 'id' as keyof T): T {
    const idx = collection.findIndex(x => x[idKey] === item[idKey]);
    if (idx >= 0) {
      collection[idx] = { ...collection[idx], ...item };
      return collection[idx];
    } else {
      collection.push(item);
      return item;
    }
  }
}

export const store = InMemoryStore.getInstance();
