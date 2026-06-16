export * from './data-ingestion';
export * from './aspect-sentiment';
export * from './topic-clustering';
export * from './trend-comparison';
export * from './alert';
export * from './drill-down';
export * from './report';

import { defaultDataImporter, defaultCleanPipeline, adapterFactory } from './data-ingestion';
import { aspectSentimentAnalyzer, sentimentModelRegistry, aspectDictionaryManager } from './aspect-sentiment';
import { topicClusteringService, topicModelRegistry } from './topic-clustering';
import { trendAnalysisService, competitorAnalysisService, versionBatchAnalysisService } from './trend-comparison';
import { alertService } from './alert';
import { drillDownService, ticketService } from './drill-down';
import { vocReportService } from './report';

export const vocPlatform = {
  data: {
    importer: defaultDataImporter,
    cleanPipeline: defaultCleanPipeline,
    adapterFactory
  },
  aspect: {
    analyzer: aspectSentimentAnalyzer,
    modelRegistry: sentimentModelRegistry,
    dictionaryManager: aspectDictionaryManager
  },
  topic: {
    service: topicClusteringService,
    modelRegistry: topicModelRegistry
  },
  trend: {
    sentiment: trendAnalysisService,
    competitor: competitorAnalysisService,
    version: versionBatchAnalysisService
  },
  alert: alertService,
  drillDown: drillDownService,
  ticket: ticketService,
  report: vocReportService,

  async initialize() {
    aspectDictionaryManager.initializeDefaults();
  },

  async processPipeline(options: {
    productId: string;
    platform: any;
    pageSize?: number;
  }) {
    await this.initialize();

    const { raw, cleaned } = await this.data.importer.fetchReviews({
      platform: options.platform,
      productId: options.productId,
      pageSize: options.pageSize || 100
    });

    const aspectResults = this.aspect.analyzer.analyze(cleaned);
    const clusters = this.topic.service.cluster(cleaned, aspectResults);

    return {
      raw,
      cleaned,
      aspectResults,
      clusters
    };
  }
};
