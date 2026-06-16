import {
  RectificationTicket, TicketStatus, CleanedReview,
  AspectSentimentResult, AspectHit, Alert, TopicCluster
} from '../../types';
import { store } from '../../common/store';
import { generateId, formatDateTime, formatDate, percentage, round } from '../../common/utils';
import { trendAnalysisService } from '../trend-comparison';

export interface DrillDownQuery {
  productId?: string;
  productIds?: string[];
  aspect?: string;
  aspects?: string[];
  polarity?: 'positive' | 'negative' | 'neutral';
  startDate?: string;
  endDate?: string;
  platform?: string;
  platforms?: string[];
  version?: string;
  batch?: string;
  rating?: number;
  minRating?: number;
  maxRating?: number;
  keyword?: string;
  topicId?: string;
  alertId?: string;
  skip?: number;
  limit?: number;
}

export interface DrillDownResult {
  total: number;
  reviews: (CleanedReview & {
    aspectResult?: AspectSentimentResult;
    matchedHits?: AspectHit[];
  })[];
  summary: {
    avgRating: number;
    positiveRate: number;
    negativeRate: number;
    topAspects: { aspect: string; count: number; positiveRate: number }[];
  };
}

export interface CreateTicketRequest {
  reviewIds?: string[];
  alertId?: string;
  topicId?: string;
  aspect?: string;
  title: string;
  description: string;
  assignee?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
}

export class DrillDownService {
  query(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    queries: DrillDownQuery
  ): DrillDownResult {
    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));

    let filtered = reviews.filter(r => !r.isSpam && !r.isDuplicate);

    if (queries.productId) {
      filtered = filtered.filter(r => r.productId === queries.productId);
    }
    if (queries.productIds && queries.productIds.length > 0) {
      filtered = filtered.filter(r => queries.productIds!.includes(r.productId));
    }
    if (queries.platform) {
      filtered = filtered.filter(r => r.platform === queries.platform);
    }
    if (queries.platforms && queries.platforms.length > 0) {
      filtered = filtered.filter(r => queries.platforms!.includes(r.platform));
    }
    if (queries.version) {
      filtered = filtered.filter(r => r.productVersion === queries.version);
    }
    if (queries.batch) {
      filtered = filtered.filter(r => r.productBatch === queries.batch);
    }
    if (queries.rating !== undefined) {
      filtered = filtered.filter(r => r.rating === queries.rating);
    }
    if (queries.minRating !== undefined) {
      filtered = filtered.filter(r => r.rating >= queries.minRating!);
    }
    if (queries.maxRating !== undefined) {
      filtered = filtered.filter(r => r.rating <= queries.maxRating!);
    }
    if (queries.startDate) {
      filtered = filtered.filter(r => formatDate(r.createdAt) >= queries.startDate!);
    }
    if (queries.endDate) {
      filtered = filtered.filter(r => formatDate(r.createdAt) <= queries.endDate!);
    }
    if (queries.keyword) {
      const kw = queries.keyword.toLowerCase();
      filtered = filtered.filter(r =>
        (r.normalizedContent || r.cleanContent || '').toLowerCase().includes(kw)
      );
    }

    if (queries.alertId) {
      const alert = store.alerts.find(a => a.id === queries.alertId);
      if (alert && alert.reviewIds) {
        const idSet = new Set(alert.reviewIds);
        filtered = filtered.filter(r => idSet.has(r.id));
      }
    }
    if (queries.topicId) {
      const topic = store.topicClusters.find(t => t.id === queries.topicId);
      if (topic) {
        const idSet = new Set(topic.reviewIds);
        filtered = filtered.filter(r => idSet.has(r.id));
      }
    }

    const matchedIds = new Set<string>();
    if (queries.aspect || queries.aspects || queries.polarity) {
      const targetAspects = queries.aspects
        || (queries.aspect ? [queries.aspect] : null);

      for (const r of filtered) {
        const ar = resultMap.get(r.id);
        if (!ar) continue;

        let match = true;
        if (targetAspects) {
          match = ar.aspects.some(h => targetAspects.includes(h.aspect));
        }
        if (match && queries.polarity) {
          if (targetAspects) {
            match = ar.aspects.some(
              h => targetAspects.includes(h.aspect) && h.polarity === queries.polarity
            );
          } else {
            match = ar.overallSentiment === queries.polarity;
          }
        }
        if (match) matchedIds.add(r.id);
      }
      filtered = filtered.filter(r => matchedIds.has(r.id));
    }

    const total = filtered.length;
    const skip = queries.skip || 0;
    const limit = queries.limit || 50;
    const paged = filtered.slice(skip, skip + limit);

    const enriched = paged.map(r => {
      const ar = resultMap.get(r.id);
      let matchedHits: AspectHit[] | undefined;

      if (ar && (queries.aspect || queries.aspects || queries.polarity)) {
        const targetAspects = queries.aspects
          || (queries.aspect ? [queries.aspect] : null);
        matchedHits = ar.aspects.filter(h => {
          let m = true;
          if (targetAspects) m = targetAspects.includes(h.aspect);
          if (m && queries.polarity) m = h.polarity === queries.polarity;
          return m;
        });
      }

      return { ...r, aspectResult: ar, matchedHits };
    });

    const summary = this.calculateSummary(filtered, resultMap);

    return { total, reviews: enriched, summary };
  }

  private calculateSummary(
    reviews: CleanedReview[],
    resultMap: Map<string, AspectSentimentResult>
  ): DrillDownResult['summary'] {
    let totalRating = 0;
    let ratingCount = 0;
    let positive = 0;
    let negative = 0;
    let neutral = 0;
    const aspectCounts: Record<string, { count: number; positive: number }> = {};

    for (const r of reviews) {
      if (r.rating) {
        totalRating += r.rating;
        ratingCount++;
      }
      const ar = resultMap.get(r.id);
      if (ar) {
        if (ar.overallSentiment === 'positive') positive++;
        else if (ar.overallSentiment === 'negative') negative++;
        else neutral++;

        for (const hit of ar.aspects) {
          if (!aspectCounts[hit.aspect]) {
            aspectCounts[hit.aspect] = { count: 0, positive: 0 };
          }
          aspectCounts[hit.aspect].count++;
          if (hit.polarity === 'positive') {
            aspectCounts[hit.aspect].positive++;
          }
        }
      }
    }

    const total = positive + negative + neutral;
    const topAspects = Object.entries(aspectCounts)
      .map(([aspect, v]) => ({
        aspect,
        count: v.count,
        positiveRate: percentage(v.positive, v.count)
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      avgRating: ratingCount > 0 ? round(totalRating / ratingCount, 2) : 0,
      positiveRate: percentage(positive, total),
      negativeRate: percentage(negative, total),
      topAspects
    };
  }

  getReviewDetail(
    reviewId: string
  ): (CleanedReview & { aspectResult?: AspectSentimentResult }) | undefined {
    const review = store.findReviewById(reviewId);
    if (!review) return undefined;
    const aspectResult = store.findAspectResult(reviewId);
    return { ...review, aspectResult };
  }

  getRelatedReviews(reviewId: string, limit: number = 10): CleanedReview[] {
    const review = store.findReviewById(reviewId);
    if (!review) return [];

    const ar = store.findAspectResult(reviewId);
    const aspects = new Set(ar?.aspects.map(h => h.aspect) || []);

    const related: CleanedReview[] = [];
    for (const r of store.cleanedReviews) {
      if (r.id === reviewId || r.isSpam || r.isDuplicate) continue;
      if (r.productId !== review.productId) continue;

      const rAr = store.findAspectResult(r.id);
      if (!rAr) continue;

      const overlap = rAr.aspects.filter(h => aspects.has(h.aspect)).length;
      if (overlap > 0) {
        related.push(r);
      }
      if (related.length >= limit) break;
    }
    return related;
  }
}

export class RectificationTicketService {
  create(req: CreateTicketRequest): RectificationTicket {
    let reviewIds: string[] = req.reviewIds || [];

    if (req.alertId && reviewIds.length === 0) {
      const alert = store.alerts.find(a => a.id === req.alertId);
      if (alert?.reviewIds) reviewIds = alert.reviewIds;
    }
    if (req.topicId && reviewIds.length === 0) {
      const topic = store.topicClusters.find(t => t.id === req.topicId);
      if (topic) reviewIds = topic.reviewIds.slice(0, 50);
    }

    const now = formatDateTime(new Date());
    const ticket: RectificationTicket = {
      id: generateId(),
      reviewIds,
      aspect: req.aspect,
      topic: req.topicId,
      title: req.title,
      description: req.description,
      assignee: req.assignee,
      status: 'pending',
      priority: req.priority || 'medium',
      createdAt: now,
      updatedAt: now
    };

    store.tickets.push(ticket);
    return ticket;
  }

  get(id: string): RectificationTicket | undefined {
    return store.tickets.find(t => t.id === id);
  }

  list(
    filters?: {
      status?: TicketStatus;
      assignee?: string;
      aspect?: string;
      priority?: RectificationTicket['priority'];
    }
  ): RectificationTicket[] {
    let result = [...store.tickets];
    if (filters?.status) result = result.filter(t => t.status === filters.status);
    if (filters?.assignee) result = result.filter(t => t.assignee === filters.assignee);
    if (filters?.aspect) result = result.filter(t => t.aspect === filters.aspect);
    if (filters?.priority) result = result.filter(t => t.priority === filters.priority);
    return result.sort((a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  updateStatus(
    id: string,
    status: TicketStatus,
    comment?: string,
    user?: string
  ): RectificationTicket | null {
    const ticket = this.get(id);
    if (!ticket) return null;

    ticket.status = status;
    ticket.updatedAt = formatDateTime(new Date());

    if (status === 'resolved') {
      ticket.resolvedAt = ticket.updatedAt;
    }

    if (comment && user) {
      if (!ticket.comments) ticket.comments = [];
      ticket.comments.push({
        user,
        content: comment,
        time: ticket.updatedAt
      });
    }

    return ticket;
  }

  assign(id: string, assignee: string, comment?: string): RectificationTicket | null {
    const ticket = this.get(id);
    if (!ticket) return null;

    ticket.assignee = assignee;
    ticket.status = 'assigned';
    ticket.updatedAt = formatDateTime(new Date());

    if (comment) {
      if (!ticket.comments) ticket.comments = [];
      ticket.comments.push({
        user: 'system',
        content: `已指派给 ${assignee}：${comment}`,
        time: ticket.updatedAt
      });
    }

    return ticket;
  }

  addComment(
    id: string,
    user: string,
    content: string
  ): RectificationTicket | null {
    const ticket = this.get(id);
    if (!ticket) return null;

    if (!ticket.comments) ticket.comments = [];
    ticket.comments.push({
      user,
      content,
      time: formatDateTime(new Date())
    });
    ticket.updatedAt = formatDateTime(new Date());
    return ticket;
  }

  setImprovementMeasures(
    id: string,
    measures: string
  ): RectificationTicket | null {
    const ticket = this.get(id);
    if (!ticket) return null;
    ticket.improvementMeasures = measures;
    ticket.updatedAt = formatDateTime(new Date());
    return ticket;
  }

  evaluateImprovementEffect(
    id: string,
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[]
  ): RectificationTicket | null {
    const ticket = this.get(id);
    if (!ticket || !ticket.resolvedAt) return null;

    const resolvedDate = new Date(ticket.resolvedAt);
    const beforeStart = new Date(resolvedDate);
    beforeStart.setDate(beforeStart.getDate() - 30);
    const afterEnd = new Date();
    const afterStart = resolvedDate;

    const beforeReviews = reviews.filter(r => {
      const d = new Date(r.createdAt);
      return d >= beforeStart && d < resolvedDate && !r.isSpam && !r.isDuplicate
        && (ticket.aspect
          ? store.findAspectResult(r.id)?.aspects.some(h => h.aspect === ticket.aspect)
          : true);
    });

    const afterReviews = reviews.filter(r => {
      const d = new Date(r.createdAt);
      return d >= afterStart && d <= afterEnd && !r.isSpam && !r.isDuplicate
        && (ticket.aspect
          ? store.findAspectResult(r.id)?.aspects.some(h => h.aspect === ticket.aspect)
          : true);
    });

    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));

    const calcPosRate = (rs: CleanedReview[]) => {
      let pos = 0, total = 0;
      for (const r of rs) {
        const ar = resultMap.get(r.id);
        if (!ar) continue;
        total++;
        if (ar.overallSentiment === 'positive') pos++;
      }
      return total > 0 ? percentage(pos, total) : 0;
    };

    const beforeRate = calcPosRate(beforeReviews);
    const afterRate = calcPosRate(afterReviews);

    ticket.improvementEffect = {
      beforePositiveRate: beforeRate,
      afterPositiveRate: afterRate,
      improvement: round(afterRate - beforeRate, 2)
    };
    ticket.updatedAt = formatDateTime(new Date());

    return ticket;
  }

  getTicketReviews(id: string): (CleanedReview & { aspectResult?: AspectSentimentResult })[] {
    const ticket = this.get(id);
    if (!ticket) return [];

    return ticket.reviewIds
      .map(rid => {
        const r = store.findReviewById(rid);
        if (!r) return null;
        const ar = store.findAspectResult(rid);
        return { ...r, aspectResult: ar };
      })
      .filter(Boolean) as (CleanedReview & { aspectResult?: AspectSentimentResult })[];
  }
}

export const drillDownService = new DrillDownService();
export const ticketService = new RectificationTicketService();
