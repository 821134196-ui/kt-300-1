import {
  VOCReport, CleanedReview, AspectSentimentResult, TopicCluster,
  Alert, NegativeReason, WordCloudItem
} from '../../types';
import { store } from '../../common/store';
import { generateId, formatDateTime, formatDate, daysAgo, percentage, round } from '../../common/utils';
import { trendAnalysisService, competitorAnalysisService } from '../trend-comparison';
import { topicClusteringService } from '../topic-clustering';
import { alertService } from '../alert';
import { aspectDictionaryManager } from '../aspect-sentiment';

export interface ReportGeneratorOptions {
  type: VOCReport['type'];
  productIds: string[];
  startDate: string;
  endDate: string;
  title?: string;
  includeWordCloud?: boolean;
  includeCompetitorCompare?: boolean;
  includeAlerts?: boolean;
  includeTickets?: boolean;
}

export interface ExportFormat {
  format: 'json' | 'markdown' | 'csv';
  filename?: string;
}

const IMPROVEMENT_TEMPLATES: Record<string, { positive: string[]; negative: string[] }> = {
  logistics: {
    positive: ['物流体验优秀，可作为卖点在营销中突出', '保持当前物流合作方与配送策略'],
    negative: ['优化仓储布局，缩短发货时效', '更换物流合作方或升级配送服务', '加强包装标准，减少运输破损']
  },
  quality: {
    positive: ['产品质量口碑良好，建议延续供应链标准', '可在宣传中强调品质保证'],
    negative: ['排查生产工艺问题，加强质检环节', '追溯问题批次，启动质量改进项目', '评估供应商物料质量，必要时更换']
  },
  price: {
    positive: ['定价策略合理，用户感知性价比高', '可参考当前价格带优化SKU布局'],
    negative: ['评估价格竞争力，考虑促销或优惠券策略', '增加赠品或增值服务提升价值感', '优化产品组合，提供不同价位选择']
  },
  appearance: {
    positive: ['外观设计获用户认可，可作为产品卖点', '保持设计团队风格与标准'],
    negative: ['调研用户审美偏好，优化产品外观设计', '改进材质工艺，提升质感与档次感', '增加配色方案，满足多样化需求']
  },
  service: {
    positive: ['客服团队表现优秀，建议保持培训标准', '可分享优秀服务案例作为标杆'],
    negative: ['加强客服培训，提升响应速度与专业度', '优化售后流程，缩短问题解决周期', '建立用户反馈快速响应机制']
  },
  battery: {
    positive: ['续航表现超出用户预期，可重点宣传', '保持电池选型与功耗优化策略'],
    negative: ['评估升级更大容量电池方案', '优化系统功耗管理，延长续航', '增加快充功能作为差异化卖点']
  },
  performance: {
    positive: ['性能流畅度获好评，保持技术优化节奏', '可在产品页突出性能参数'],
    negative: ['优化系统性能，减少卡顿现象', '评估升级芯片/内存配置方案', '加强散热设计，解决发热问题']
  }
};

export class ImprovementSuggestionEngine {
  generate(
    aspects: VOCReport['topAspects'],
    negativeReasons: NegativeReason[]
  ): string[] {
    const suggestions: string[] = [];

    for (const aspect of aspects) {
      const templates = IMPROVEMENT_TEMPLATES[aspect.aspect];
      if (!templates) continue;

      if (aspect.negativeRate >= 40) {
        suggestions.push(...templates.negative.slice(0, 2));
      } else if (aspect.positiveRate >= 70) {
        suggestions.push(...templates.positive.slice(0, 1));
      }
    }

    if (negativeReasons.length > 0) {
      const topReason = negativeReasons[0];
      suggestions.push(
        `重点关注TOP1差评原因「${topReason.reason}」（${topReason.count}条，占比${topReason.percentage}%），建议成立专项小组分析根因`
      );
    }

    if (aspects.some(a => a.trend === 'down' && a.negativeRate >= 30)) {
      const worsening = aspects.filter(a => a.trend === 'down' && a.negativeRate >= 30);
      suggestions.push(
        `以下方面${worsening.map(a => a.aspect).join('、')}呈现恶化趋势，建议提前介入防止口碑下滑`
      );
    }

    return suggestions.slice(0, 10);
  }
}

export class VOCReportService {
  private suggestionEngine = new ImprovementSuggestionEngine();

  async generate(options: ReportGeneratorOptions): Promise<VOCReport> {
    const {
      type, productIds, startDate, endDate,
      title, includeAlerts = true
    } = options;

    const reviews = store.cleanedReviews.filter(r => {
      const date = formatDate(r.createdAt);
      if (date < startDate || date > endDate) return false;
      if (productIds.length > 0 && !productIds.includes(r.productId)) return false;
      return !r.isSpam && !r.isDuplicate;
    });

    const reviewIds = new Set(reviews.map(r => r.id));
    const aspectResults = store.aspectResults.filter(ar => reviewIds.has(ar.reviewId));

    const trend = trendAnalysisService.analyzeSentimentTrend(
      reviews, aspectResults, startDate, endDate
    );
    const aspectTrend = trendAnalysisService.analyzeAspectTrend(
      reviews, aspectResults, startDate, endDate
    );
    const negativeReasons = trendAnalysisService.getTopNegativeReasons(
      reviews, aspectResults, 10
    );

    const prevStart = this.getPreviousPeriod(startDate, endDate);
    const prevReviews = store.cleanedReviews.filter(r => {
      const date = formatDate(r.createdAt);
      return date >= prevStart.startDate && date <= prevStart.endDate
        && (productIds.length === 0 || productIds.includes(r.productId))
        && !r.isSpam && !r.isDuplicate;
    });
    const prevIds = new Set(prevReviews.map(r => r.id));
    const prevResults = store.aspectResults.filter(ar => prevIds.has(ar.reviewId));
    const prevTrend = trendAnalysisService.analyzeSentimentTrend(
      prevReviews, prevResults, prevStart.startDate, prevStart.endDate
    );

    const currentPosRate = this.avgPositiveRate(trend);
    const prevPosRate = this.avgPositiveRate(prevTrend);
    const overallTrend = currentPosRate > prevPosRate + 3 ? 'up'
      : currentPosRate < prevPosRate - 3 ? 'down' : 'stable';

    const topAspects = this.calculateTopAspects(aspectTrend, startDate, endDate);

    const allClusters = topicClusteringService.cluster(reviews, aspectResults);
    const hotTopics = topicClusteringService.getHotTopics(allClusters, 5);

    const suggestions = this.suggestionEngine.generate(topAspects, negativeReasons);

    let reportAlerts: Alert[] = [];
    if (includeAlerts) {
      reportAlerts = alertService.getAlerts().filter(a => {
        const date = formatDate(a.createdAt);
        return date >= startDate && date <= endDate;
      }).slice(0, 10);
    }

    const total = reviews.length;
    const positive = aspectResults.filter(r => r.overallSentiment === 'positive').length;
    const negative = aspectResults.filter(r => r.overallSentiment === 'negative').length;
    const avgRating = reviews.length > 0
      ? round(reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length, 2)
      : 0;

    const report: VOCReport = {
      id: generateId(),
      title: title || this.generateDefaultTitle(type, startDate, endDate),
      type,
      productIds,
      startDate,
      endDate,
      generatedAt: formatDateTime(new Date()),
      summary: {
        totalReviews: total,
        avgRating,
        positiveRate: percentage(positive, aspectResults.length),
        negativeRate: percentage(negative, aspectResults.length),
        trend: overallTrend
      },
      topAspects,
      topNegativeReasons: negativeReasons,
      hotTopics,
      improvementSuggestions: suggestions,
      alerts: reportAlerts
    };

    store.reports.push(report);
    return report;
  }

  get(id: string): VOCReport | undefined {
    return store.reports.find(r => r.id === id);
  }

  list(): VOCReport[] {
    return [...store.reports].sort(
      (a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime()
    );
  }

  export(
    report: VOCReport,
    format: ExportFormat
  ): { content: string; filename: string; contentType: string } {
    const filename = format.filename || `VOC-Report-${report.id}.${format.format}`;
    let contentType: string;
    let content: string;

    switch (format.format) {
      case 'json':
        contentType = 'application/json';
        content = JSON.stringify(report, null, 2);
        break;
      case 'markdown':
        contentType = 'text/markdown';
        content = this.exportToMarkdown(report);
        break;
      case 'csv':
        contentType = 'text/csv';
        content = this.exportToCSV(report);
        break;
      default:
        contentType = 'application/json';
        content = JSON.stringify(report, null, 2);
    }

    return { content, filename, contentType };
  }

  private exportToMarkdown(report: VOCReport): string {
    const lines: string[] = [];

    lines.push(`# ${report.title}`);
    lines.push('');
    lines.push(`- **报告类型**: ${report.type}`);
    lines.push(`- **生成时间**: ${report.generatedAt}`);
    lines.push(`- **统计周期**: ${report.startDate} ~ ${report.endDate}`);
    lines.push(`- **涉及商品**: ${report.productIds.length > 0 ? report.productIds.join(', ') : '全部'}`);
    lines.push('');

    lines.push('## 一、总体概览');
    lines.push('');
    lines.push(`| 指标 | 数值 |`);
    lines.push(`|------|------|`);
    lines.push(`| 评论总数 | ${report.summary.totalReviews} |`);
    lines.push(`| 平均评分 | ${report.summary.avgRating} ⭐ |`);
    lines.push(`| 好评率 | ${report.summary.positiveRate}% |`);
    lines.push(`| 差评率 | ${report.summary.negativeRate}% |`);
    lines.push(`| 口碑趋势 | ${this.trendEmoji(report.summary.trend)} ${this.trendText(report.summary.trend)} |`);
    lines.push('');

    lines.push('## 二、各维度表现');
    lines.push('');
    lines.push(`| 维度 | 好评率 | 差评率 | 趋势 |`);
    lines.push(`|------|--------|--------|------|`);
    for (const a of report.topAspects) {
      const dict = aspectDictionaryManager.getByName(a.aspect);
      lines.push(`| ${dict?.displayName || a.aspect} | ${a.positiveRate}% | ${a.negativeRate}% | ${this.trendEmoji(a.trend)} |`);
    }
    lines.push('');

    lines.push('## 三、TOP差评原因');
    lines.push('');
    for (let i = 0; i < report.topNegativeReasons.length; i++) {
      const r = report.topNegativeReasons[i];
      lines.push(`${i + 1}. **${r.reason}**: ${r.count}条 (${r.percentage}%)`);
    }
    lines.push('');

    lines.push('## 四、热点话题');
    lines.push('');
    for (const t of report.hotTopics) {
      lines.push(`- **${t.name}** (${t.size}条，情感: ${t.sentiment})`);
      lines.push(`  关键词: ${t.keywords.slice(0, 5).join('、')}`);
    }
    lines.push('');

    lines.push('## 五、改进建议');
    lines.push('');
    for (let i = 0; i < report.improvementSuggestions.length; i++) {
      lines.push(`${i + 1}. ${report.improvementSuggestions[i]}`);
    }
    lines.push('');

    if (report.alerts.length > 0) {
      lines.push('## 六、告警信息');
      lines.push('');
      for (const a of report.alerts) {
        lines.push(`- [${a.level.toUpperCase()}] **${a.title}**: ${a.description}`);
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  private exportToCSV(report: VOCReport): string {
    const lines: string[] = [];

    lines.push('Section,Metric,Value');
    lines.push(`Summary,TotalReviews,${report.summary.totalReviews}`);
    lines.push(`Summary,AvgRating,${report.summary.avgRating}`);
    lines.push(`Summary,PositiveRate,${report.summary.positiveRate}%`);
    lines.push(`Summary,NegativeRate,${report.summary.negativeRate}%`);
    lines.push(`Summary,Trend,${report.summary.trend}`);
    lines.push('');

    lines.push('Aspect,AspectName,PositiveRate,NegativeRate,Trend');
    for (const a of report.topAspects) {
      const dict = aspectDictionaryManager.getByName(a.aspect);
      lines.push(`${a.aspect},${dict?.displayName || a.aspect},${a.positiveRate}%,${a.negativeRate}%,${a.trend}`);
    }
    lines.push('');

    lines.push('Rank,NegativeReason,Aspect,Count,Percentage');
    for (let i = 0; i < report.topNegativeReasons.length; i++) {
      const r = report.topNegativeReasons[i];
      lines.push(`${i + 1},${r.reason},${r.aspect},${r.count},${r.percentage}%`);
    }
    lines.push('');

    lines.push('SuggestionIndex,Suggestion');
    for (let i = 0; i < report.improvementSuggestions.length; i++) {
      lines.push(`${i + 1},"${report.improvementSuggestions[i].replace(/"/g, '""')}"`);
    }

    return lines.join('\n');
  }

  private getPreviousPeriod(start: string, end: string): { startDate: string; endDate: string } {
    const startD = new Date(start);
    const endD = new Date(end);
    const days = Math.floor((endD.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    const prevEnd = new Date(startD);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - days + 1);
    return {
      startDate: formatDate(prevStart),
      endDate: formatDate(prevEnd)
    };
  }

  private avgPositiveRate(trend: { positiveRate: number }[]): number {
    if (trend.length === 0) return 0;
    return trend.reduce((s, p) => s + p.positiveRate, 0) / trend.length;
  }

  private calculateTopAspects(
    aspectTrend: { aspect: string; positiveRate: number; negativeRate: number; date: string }[],
    start: string,
    end: string
  ): VOCReport['topAspects'] {
    const grouped: Record<string, { posRates: number[]; negRates: number[] }> = {};

    for (const p of aspectTrend) {
      if (!grouped[p.aspect]) grouped[p.aspect] = { posRates: [], negRates: [] };
      grouped[p.aspect].posRates.push(p.positiveRate);
      grouped[p.aspect].negRates.push(p.negativeRate);
    }

    const midDate = this.getMidDate(start, end);
    const firstHalf: Record<string, { posRates: number[] }> = {};
    const secondHalf: Record<string, { posRates: number[] }> = {};

    for (const p of aspectTrend) {
      const target = p.date < midDate ? firstHalf : secondHalf;
      if (!target[p.aspect]) target[p.aspect] = { posRates: [] };
      target[p.aspect].posRates.push(p.positiveRate);
    }

    const avg = (arr: number[]) => arr.length > 0 ? arr.reduce((s, n) => s + n, 0) / arr.length : 0;

    return Object.entries(grouped).map(([aspect, v]) => {
      const fh = avg(firstHalf[aspect]?.posRates || []);
      const sh = avg(secondHalf[aspect]?.posRates || []);
      const trend: 'up' | 'down' | 'stable' = sh > fh + 3 ? 'up' : sh < fh - 3 ? 'down' : 'stable';

      return {
        aspect,
        positiveRate: round(avg(v.posRates), 2),
        negativeRate: round(avg(v.negRates), 2),
        trend
      };
    }).sort((a, b) => b.negativeRate - a.negativeRate);
  }

  private getMidDate(start: string, end: string): string {
    const s = new Date(start);
    const e = new Date(end);
    const mid = new Date((s.getTime() + e.getTime()) / 2);
    return formatDate(mid);
  }

  private generateDefaultTitle(
    type: VOCReport['type'],
    start: string,
    end: string
  ): string {
    const typeText: Record<string, string> = {
      weekly: '周度',
      monthly: '月度',
      custom: '自定义周期',
      alert: '告警专项'
    };
    return `${typeText[type]}VOC用户之声报告 (${start} ~ ${end})`;
  }

  private trendEmoji(trend: 'up' | 'down' | 'stable'): string {
    return trend === 'up' ? '📈' : trend === 'down' ? '📉' : '➡️';
  }

  private trendText(trend: 'up' | 'down' | 'stable'): string {
    return trend === 'up' ? '上升' : trend === 'down' ? '下降' : '平稳';
  }
}

export const vocReportService = new VOCReportService();
