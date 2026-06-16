import {
  Alert, AlertLevel, AlertType, CleanedReview, AspectSentimentResult,
  TopicCluster, SentimentTrendPoint, AspectTrendPoint
} from '../../types';
import { store } from '../../common/store';
import { generateId, formatDateTime, formatDate, dateRange, percentage, round } from '../../common/utils';
import { trendAnalysisService } from '../trend-comparison';

export interface AlertRule {
  id: string;
  type: AlertType;
  name: string;
  enabled: boolean;
  thresholds: {
    negativeSurgeRate?: number;
    negativeSurgeMinCount?: number;
    newTopicSize?: number;
    aspectDeterioration?: number;
    windowDays?: number;
  };
  notifyChannels: ('email' | 'sms' | 'webhook' | 'inapp')[];
  notifyEmails?: string[];
  webhookUrl?: string;
}

export interface AlertNotification {
  send(alert: Alert, channels: AlertRule['notifyChannels']): Promise<boolean>;
}

const DEFAULT_RULES: AlertRule[] = [
  {
    id: 'rule-negative-surge',
    type: 'negative_surge',
    name: '差评激增告警',
    enabled: true,
    thresholds: {
      negativeSurgeRate: 50,
      negativeSurgeMinCount: 10,
      windowDays: 3
    },
    notifyChannels: ['email', 'inapp'],
    notifyEmails: ['ops@example.com']
  },
  {
    id: 'rule-new-negative-topic',
    type: 'new_negative_topic',
    name: '新负面主题涌现',
    enabled: true,
    thresholds: {
      newTopicSize: 5,
      windowDays: 7
    },
    notifyChannels: ['inapp'],
    notifyEmails: ['product@example.com']
  },
  {
    id: 'rule-aspect-deterioration',
    type: 'aspect_deterioration',
    name: '特定方面恶化',
    enabled: true,
    thresholds: {
      aspectDeterioration: 15,
      windowDays: 7
    },
    notifyChannels: ['email', 'inapp'],
    notifyEmails: ['quality@example.com']
  }
];

export class NegativeSurgeDetector {
  detect(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    threshold: number = 50,
    minCount: number = 10,
    windowDays: number = 3
  ): Alert | null {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - windowDays * 2);

    const trend = trendAnalysisService.analyzeSentimentTrend(
      reviews, aspectResults,
      formatDate(startDate), formatDate(endDate)
    );

    if (trend.length < windowDays * 2) return null;

    const baseline = trend.slice(0, windowDays);
    const current = trend.slice(-windowDays);

    const baselineNegRate = baseline.reduce((s, p) => s + p.negativeRate, 0) / baseline.length;
    const currentNegRate = current.reduce((s, p) => s + p.negativeRate, 0) / current.length;
    const currentTotal = current.reduce((s, p) => s + p.negative, 0);

    const surgeRate = baselineNegRate > 0
      ? ((currentNegRate - baselineNegRate) / baselineNegRate) * 100
      : currentNegRate * 10;

    if (surgeRate >= threshold && currentTotal >= minCount) {
      const level: AlertLevel = surgeRate >= 100 ? 'critical' : surgeRate >= 75 ? 'warning' : 'info';
      const affectedReviewIds = this.getAffectedReviewIds(reviews, aspectResults, windowDays);

      return {
        id: generateId(),
        type: 'negative_surge',
        level,
        title: `差评激增告警：${round(surgeRate, 1)}%`,
        description: `近${windowDays}天差评率从${round(baselineNegRate, 1)}%上升至${round(currentNegRate, 1)}%，共${currentTotal}条差评`,
        metric: 'negativeRate',
        currentValue: round(currentNegRate, 2),
        threshold,
        trend: 'up',
        reviewIds: affectedReviewIds,
        createdAt: formatDateTime(new Date()),
        acknowledged: false
      };
    }
    return null;
  }

  private getAffectedReviewIds(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    windowDays: number
  ): string[] {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - windowDays);
    const startStr = formatDate(startDate);

    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));
    return reviews
      .filter(r => formatDate(r.createdAt) >= startStr && !r.isSpam && !r.isDuplicate)
      .filter(r => resultMap.get(r.id)?.overallSentiment === 'negative')
      .map(r => r.id)
      .slice(0, 20);
  }
}

export class NewNegativeTopicDetector {
  detect(
    currentClusters: TopicCluster[],
    historicalClusters: TopicCluster[],
    threshold: number = 5
  ): Alert | null {
    const historicalKeywords = new Set(
      historicalClusters
        .filter(c => c.createdAt)
        .flatMap(c => c.keywords)
    );

    const newNegativeTopics = currentClusters.filter(c => {
      if (c.sentiment !== 'negative' || c.size < threshold) return false;
      const newKeywords = c.keywords.filter(k => !historicalKeywords.has(k));
      return newKeywords.length >= 1;
    });

    if (newNegativeTopics.length > 0) {
      const topTopic = newNegativeTopics.sort((a, b) => b.size - a.size)[0];
      const level: AlertLevel = topTopic.size >= 20 ? 'critical' : topTopic.size >= 10 ? 'warning' : 'info';

      return {
        id: generateId(),
        type: 'new_negative_topic',
        level,
        title: `新负面主题涌现：${topTopic.name}`,
        description: `检测到${newNegativeTopics.length}个新负面主题，最大主题「${topTopic.name}」涉及${topTopic.size}条评论，关键词：${topTopic.keywords.slice(0, 5).join('、')}`,
        affectedTopics: newNegativeTopics.map(t => t.id),
        reviewIds: topTopic.reviewIds.slice(0, 20),
        createdAt: formatDateTime(new Date()),
        acknowledged: false
      };
    }
    return null;
  }
}

export class AspectDeteriorationDetector {
  detect(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    threshold: number = 15,
    windowDays: number = 7
  ): Alert | null {
    const endDate = new Date();
    const midDate = new Date();
    midDate.setDate(endDate.getDate() - windowDays);
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - windowDays * 2);

    const currentTrend = trendAnalysisService.analyzeAspectTrend(
      reviews, aspectResults,
      formatDate(midDate), formatDate(endDate)
    );

    const baselineTrend = trendAnalysisService.analyzeAspectTrend(
      reviews, aspectResults,
      formatDate(startDate), formatDate(midDate)
    );

    const aspectBaseline: Record<string, number> = {};
    const aspectCurrent: Record<string, number> = {};

    for (const p of baselineTrend) {
      aspectBaseline[p.aspect] = (aspectBaseline[p.aspect] || 0) + p.negativeRate;
    }
    for (const p of currentTrend) {
      aspectCurrent[p.aspect] = (aspectCurrent[p.aspect] || 0) + p.negativeRate;
    }

    const deterioratedAspects: string[] = [];
    let maxDeterioration = 0;

    for (const aspect of Object.keys(aspectCurrent)) {
      const baseline = aspectBaseline[aspect] || 0;
      const current = aspectCurrent[aspect];
      if (baseline === 0 && current >= threshold) {
        deterioratedAspects.push(aspect);
        maxDeterioration = Math.max(maxDeterioration, current);
      } else if (baseline > 0) {
        const diff = current - baseline;
        if (diff >= threshold) {
          deterioratedAspects.push(aspect);
          maxDeterioration = Math.max(maxDeterioration, diff);
        }
      }
    }

    if (deterioratedAspects.length > 0) {
      const level: AlertLevel = maxDeterioration >= 30 ? 'critical' : maxDeterioration >= 20 ? 'warning' : 'info';
      const affectedReviewIds = this.getAffectedReviewIds(reviews, aspectResults, deterioratedAspects, windowDays);

      return {
        id: generateId(),
        type: 'aspect_deterioration',
        level,
        title: `方面恶化告警：${deterioratedAspects.length}个维度`,
        description: `检测到${deterioratedAspects.length}个评价方面恶化：${deterioratedAspects.join('、')}，最大恶化幅度${round(maxDeterioration, 1)}%`,
        metric: 'aspectNegativeRate',
        currentValue: round(maxDeterioration, 2),
        threshold,
        trend: 'up',
        affectedAspects: deterioratedAspects,
        reviewIds: affectedReviewIds,
        createdAt: formatDateTime(new Date()),
        acknowledged: false
      };
    }
    return null;
  }

  private getAffectedReviewIds(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    aspects: string[],
    windowDays: number
  ): string[] {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - windowDays);
    const startStr = formatDate(startDate);

    const resultMap = new Map(aspectResults.map(a => [a.reviewId, a]));
    const ids: string[] = [];

    for (const r of reviews) {
      if (formatDate(r.createdAt) < startStr || r.isSpam || r.isDuplicate) continue;
      const ar = resultMap.get(r.id);
      if (!ar) continue;
      const hasDeteriorated = ar.aspects.some(
        h => aspects.includes(h.aspect) && h.polarity === 'negative'
      );
      if (hasDeteriorated) {
        ids.push(r.id);
        if (ids.length >= 20) break;
      }
    }
    return ids;
  }
}

export class ConsoleNotifier implements AlertNotification {
  async send(alert: Alert, channels: AlertRule['notifyChannels']): Promise<boolean> {
    for (const channel of channels) {
      console.log(`[${channel.toUpperCase()}] Alert [${alert.level}]: ${alert.title}`);
      console.log(`  ${alert.description}`);
    }
    return true;
  }
}

export class AlertService {
  private rules: AlertRule[] = [...DEFAULT_RULES];
  private notifiers: Map<string, AlertNotification> = new Map();
  private negativeSurgeDetector = new NegativeSurgeDetector();
  private newTopicDetector = new NewNegativeTopicDetector();
  private aspectDeteriorationDetector = new AspectDeteriorationDetector();

  constructor() {
    this.registerNotifier('default', new ConsoleNotifier());
  }

  registerNotifier(id: string, notifier: AlertNotification): void {
    this.notifiers.set(id, notifier);
  }

  getRules(): AlertRule[] {
    return this.rules;
  }

  updateRule(id: string, updates: Partial<AlertRule>): AlertRule | null {
    const idx = this.rules.findIndex(r => r.id === id);
    if (idx < 0) return null;
    this.rules[idx] = { ...this.rules[idx], ...updates };
    return this.rules[idx];
  }

  async runAllChecks(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[],
    currentClusters: TopicCluster[],
    historicalClusters: TopicCluster[]
  ): Promise<Alert[]> {
    const alerts: Alert[] = [];

    for (const rule of this.rules.filter(r => r.enabled)) {
      let alert: Alert | null = null;

      switch (rule.type) {
        case 'negative_surge':
          alert = this.negativeSurgeDetector.detect(
            reviews, aspectResults,
            rule.thresholds.negativeSurgeRate,
            rule.thresholds.negativeSurgeMinCount,
            rule.thresholds.windowDays
          );
          break;
        case 'new_negative_topic':
          alert = this.newTopicDetector.detect(
            currentClusters, historicalClusters,
            rule.thresholds.newTopicSize
          );
          break;
        case 'aspect_deterioration':
          alert = this.aspectDeteriorationDetector.detect(
            reviews, aspectResults,
            rule.thresholds.aspectDeterioration,
            rule.thresholds.windowDays
          );
          break;
      }

      if (alert) {
        store.alerts.push(alert);
        alerts.push(alert);
        await this.notify(alert, rule);
      }
    }

    return alerts;
  }

  private async notify(alert: Alert, rule: AlertRule): Promise<void> {
    for (const notifier of this.notifiers.values()) {
      await notifier.send(alert, rule.notifyChannels);
    }
  }

  getAlerts(level?: AlertLevel, acknowledged?: boolean): Alert[] {
    return store.alerts.filter(a => {
      if (level && a.level !== level) return false;
      if (acknowledged !== undefined && a.acknowledged !== acknowledged) return false;
      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  acknowledgeAlert(id: string): Alert | null {
    const alert = store.alerts.find(a => a.id === id);
    if (!alert) return null;
    alert.acknowledged = true;
    return alert;
  }

  getAlert(id: string): Alert | undefined {
    return store.alerts.find(a => a.id === id);
  }
}

export const alertService = new AlertService();
