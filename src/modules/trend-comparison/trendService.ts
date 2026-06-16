import {
  CleanedReview, AspectSentimentResult, SentimentTrendPoint,
  AspectTrendPoint, NegativeReason, CompetitorCompareItem,
  VersionCompareResult
} from '../../types';
import { formatDate, dateRange, percentage, round, topN, groupBy } from '../../common/utils';
import { aspectDictionaryManager } from '../aspect-sentiment';

export class TrendAnalysisService {
  analyzeSentimentTrend(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    startDate: string,
    endDate: string
  ): SentimentTrendPoint[] {
    const dates = dateRange(startDate, endDate);
    const reviewMap = new Map(reviews.map(r => [r.id, r]));
    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));

    const grouped = groupBy(
      reviews.filter(r => !r.isSpam && !r.isDuplicate),
      r => formatDate(r.createdAt)
    );

    return dates.map(date => {
      const dayReviews = grouped[date] || [];
      let positive = 0, negative = 0, neutral = 0;
      let totalRating = 0, ratingCount = 0;

      for (const review of dayReviews) {
        const ar = resultMap.get(review.id);
        if (ar) {
          if (ar.overallSentiment === 'positive') positive++;
          else if (ar.overallSentiment === 'negative') negative++;
          else neutral++;
        }
        if (review.rating) {
          totalRating += review.rating;
          ratingCount++;
        }
      }

      const total = dayReviews.length;
      return {
        date,
        total,
        positive,
        negative,
        neutral,
        positiveRate: percentage(positive, total),
        negativeRate: percentage(negative, total),
        avgRating: ratingCount > 0 ? round(totalRating / ratingCount, 2) : 0
      };
    });
  }

  analyzeAspectTrend(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    startDate: string,
    endDate: string,
    targetAspects?: string[]
  ): AspectTrendPoint[] {
    const dates = dateRange(startDate, endDate);
    const reviewMap = new Map(reviews.map(r => [r.id, r]));
    const allAspects = targetAspects || aspectDictionaryManager.list().map((d: any) => d.name);
    const points: AspectTrendPoint[] = [];

    for (const date of dates) {
      const dayReviews = reviews.filter(
        r => formatDate(r.createdAt) === date && !r.isSpam && !r.isDuplicate
      );
      const dayIds = new Set(dayReviews.map(r => r.id));
      const dayResults = aspectResults.filter(ar => dayIds.has(ar.reviewId));

      for (const aspect of allAspects) {
        let positive = 0, negative = 0, neutral = 0;

        for (const ar of dayResults) {
          const hits = ar.aspects.filter(a => a.aspect === aspect);
          if (hits.length > 0) {
            const avgPolarity = hits.reduce((sum, h) => {
              if (h.polarity === 'positive') return sum + 1;
              if (h.polarity === 'negative') return sum - 1;
              return sum;
            }, 0) / hits.length;

            if (avgPolarity > 0.2) positive++;
            else if (avgPolarity < -0.2) negative++;
            else neutral++;
          }
        }

        const total = positive + negative + neutral;
        if (total > 0) {
          points.push({
            date,
            aspect,
            positive,
            negative,
            neutral,
            positiveRate: percentage(positive, total),
            negativeRate: percentage(negative, total)
          });
        }
      }
    }

    return points;
  }

  getTopNegativeReasons(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    limit: number = 10
  ): NegativeReason[] {
    const reviewMap = new Map(reviews.map(r => [r.id, r]));
    const reasonMap = new Map<string, { count: number; reviewIds: string[]; aspect: string }>();

    for (const ar of aspectResults) {
      for (const hit of ar.aspects) {
        if (hit.polarity === 'negative') {
          const key = `${hit.aspect}:${hit.keyword}`;
          if (!reasonMap.has(key)) {
            reasonMap.set(key, { count: 0, reviewIds: [], aspect: hit.aspect });
          }
          const entry = reasonMap.get(key)!;
          entry.count++;
          if (entry.reviewIds.length < 5) {
            entry.reviewIds.push(ar.reviewId);
          }
        }
      }
    }

    const totalNegative = aspectResults.filter(ar => ar.overallSentiment === 'negative').length;
    const reasons: NegativeReason[] = [];

    for (const [key, value] of reasonMap) {
      const [aspect, keyword] = key.split(':');
      const dict = aspectDictionaryManager.getByName(aspect);
      reasons.push({
        reason: `${dict?.displayName || aspect}-${keyword}`,
        aspect,
        count: value.count,
        percentage: percentage(value.count, totalNegative),
        exampleReviewIds: value.reviewIds
      });
    }

    return topN(reasons, limit, (r: NegativeReason) => r.count);
  }
}

export class CompetitorAnalysisService {
  compare(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    productIds: string[]
  ): CompetitorCompareItem[] {
    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));
    const products = groupBy(reviews, r => r.productId);
    const targetProducts = productIds.length > 0 ? productIds : Object.keys(products);

    return targetProducts.map(pid => {
      const productReviews = products[pid] || [];
      const validReviews = productReviews.filter(r => !r.isSpam && !r.isDuplicate);
      const results = validReviews
        .map(r => resultMap.get(r.id))
        .filter(Boolean) as AspectSentimentResult[];

      const total = results.length;
      const positive = results.filter(r => r.overallSentiment === 'positive').length;
      const negative = results.filter(r => r.overallSentiment === 'negative').length;
      const avgRating = validReviews.length > 0
        ? round(validReviews.reduce((s, r) => s + (r.rating || 0), 0) / validReviews.length, 2)
        : 0;

      const aspectScores: Record<string, number> = {};
      const allAspects = aspectDictionaryManager.list();

      for (const dict of allAspects) {
        let aspectPositive = 0;
        let aspectTotal = 0;
        for (const ar of results) {
          const hits = ar.aspects.filter(a => a.aspect === dict.name);
          if (hits.length > 0) {
            aspectTotal++;
            if (hits.some(h => h.polarity === 'positive')) {
              aspectPositive++;
            }
          }
        }
        aspectScores[dict.name] = aspectTotal > 0 ? percentage(aspectPositive, aspectTotal) : 0;
      }

      return {
        productId: pid,
        productName: validReviews[0]?.productName || pid,
        totalReviews: validReviews.length,
        avgRating,
        positiveRate: percentage(positive, total),
        negativeRate: percentage(negative, total),
        aspectScores
      };
    });
  }
}

export class VersionBatchAnalysisService {
  compareVersions(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    versionA: string,
    versionB: string
  ): VersionCompareResult {
    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));

    const reviewsA = reviews.filter(r => r.productVersion === versionA && !r.isSpam && !r.isDuplicate);
    const reviewsB = reviews.filter(r => r.productVersion === versionB && !r.isSpam && !r.isDuplicate);

    const resultsA = reviewsA.map(r => resultMap.get(r.id)).filter(Boolean) as AspectSentimentResult[];
    const resultsB = reviewsB.map(r => resultMap.get(r.id)).filter(Boolean) as AspectSentimentResult[];

    const scoreA = this.calculateOverallScore(resultsA);
    const scoreB = this.calculateOverallScore(resultsB);

    const aspectDiffs: VersionCompareResult['aspectDiffs'] = {};
    const regressionAspects: string[] = [];
    const allAspects = aspectDictionaryManager.list();

    for (const dict of allAspects) {
      const sA = this.calculateAspectScore(resultsA, dict.name);
      const sB = this.calculateAspectScore(resultsB, dict.name);
      const diff = round(sB - sA, 2);

      aspectDiffs[dict.name] = {
        scoreA: sA,
        scoreB: sB,
        diff,
        isRegression: diff <= -5
      };

      if (diff <= -5) {
        regressionAspects.push(dict.name);
      }
    }

    return {
      versionA,
      versionB,
      overallDiff: round(scoreB - scoreA, 2),
      aspectDiffs,
      regressionAspects
    };
  }

  compareBatches(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    batchA: string,
    batchB: string
  ): VersionCompareResult {
    const reviewsA = reviews.map(r => ({ ...r, productVersion: r.productBatch } as CleanedReview));
    return this.compareVersions(reviewsA, aspectResults, batchA, batchB);
  }

  private calculateOverallScore(results: AspectSentimentResult[]): number {
    if (results.length === 0) return 0;
    const positive = results.filter(r => r.overallSentiment === 'positive').length;
    return percentage(positive, results.length);
  }

  private calculateAspectScore(results: AspectSentimentResult[], aspect: string): number {
    let positive = 0;
    let total = 0;

    for (const ar of results) {
      const hits = ar.aspects.filter(a => a.aspect === aspect);
      if (hits.length > 0) {
        total++;
        if (hits.some(h => h.polarity === 'positive')) {
          positive++;
        }
      }
    }

    return total > 0 ? percentage(positive, total) : 0;
  }

  detectQualityRegression(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[]
  ): { batch: string; aspects: string[]; severity: 'low' | 'medium' | 'high' }[] {
    const batches = [...new Set(reviews.map(r => r.productBatch).filter(Boolean))].sort() as string[];
    const regressions: { batch: string; aspects: string[]; severity: 'low' | 'medium' | 'high' }[] = [];

    for (let i = 1; i < batches.length; i++) {
      const compare = this.compareBatches(reviews, aspectResults, batches[i - 1], batches[i]);
      if (compare.regressionAspects.length > 0) {
        const severity = compare.regressionAspects.length >= 3 ? 'high'
          : compare.regressionAspects.length >= 2 ? 'medium' : 'low';
        regressions.push({
          batch: batches[i],
          aspects: compare.regressionAspects,
          severity
        });
      }
    }

    return regressions;
  }
}

export const trendAnalysisService = new TrendAnalysisService();
export const competitorAnalysisService = new CompetitorAnalysisService();
export const versionBatchAnalysisService = new VersionBatchAnalysisService();
