import express, { Request, Response } from 'express';
import cors from 'cors';
import { vocPlatform } from '../modules';
import { store } from '../common/store';
import { daysAgo, formatDate } from '../common/utils';
import * as types from '../types';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

vocPlatform.initialize();

app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    stats: {
      rawReviews: store.rawReviews.length,
      cleanedReviews: store.cleanedReviews.length,
      aspectResults: store.aspectResults.length,
      topicClusters: store.topicClusters.length,
      alerts: store.alerts.length,
      tickets: store.tickets.length,
      reports: store.reports.length,
      aspectDictionaries: store.aspectDictionaries.length
    }
  });
});

app.post('/api/data/import', async (req: Request, res: Response) => {
  try {
    const { platform, data, format = 'json' } = req.body;
    const result = vocPlatform.data.importer.importFromFile(
      JSON.stringify(data),
      format,
      { platform }
    );
    const aspectResults = vocPlatform.aspect.analyzer.analyze(result.cleaned);
    const clusters = vocPlatform.topic.service.cluster(result.cleaned, aspectResults);
    res.json({
      success: true,
      rawCount: result.raw.length,
      cleanedCount: result.cleaned.length,
      aspectCount: aspectResults.length,
      clusterCount: clusters.length
    });
  } catch (e: any) {
    res.status(400).json({ success: false, error: e.message });
  }
});

app.post('/api/data/fetch', async (req: Request, res: Response) => {
  try {
    const { platform, productId, pageSize = 50 } = req.body;
    const result = await vocPlatform.data.importer.fetchReviews({
      platform, productId, pageSize
    });
    const aspectResults = vocPlatform.aspect.analyzer.analyze(result.cleaned);
    const clusters = vocPlatform.topic.service.cluster(result.cleaned, aspectResults);
    res.json({
      success: true,
      rawCount: result.raw.length,
      cleanedCount: result.cleaned.length,
      aspectCount: aspectResults.length,
      clusterCount: clusters.length
    });
  } catch (e: any) {
    res.status(400).json({ success: false, error: e.message });
  }
});

app.get('/api/reviews', (req: Request, res: Response) => {
  const { productId, startDate, endDate, skip = '0', limit = '50' } = req.query;
  let reviews = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);

  if (productId) reviews = reviews.filter(r => r.productId === productId as string);
  if (startDate) reviews = reviews.filter(r => formatDate(r.createdAt) >= (startDate as unknown as string));
  if (endDate) reviews = reviews.filter(r => formatDate(r.createdAt) <= (endDate as unknown as string));

  const total = reviews.length;
  const skipNum = parseInt(skip as string);
  const limitNum = parseInt(limit as string);
  const paged = reviews.slice(skipNum, skipNum + limitNum);

  const enriched = paged.map(r => ({
    ...r,
    aspectResult: store.findAspectResult(r.id)
  }));

  res.json({ total, data: enriched });
});

app.get('/api/reviews/:id', (req: Request, res: Response) => {
  const detail = vocPlatform.drillDown.getReviewDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '评论不存在' });
    return;
  }
  const related = vocPlatform.drillDown.getRelatedReviews(req.params.id, 5);
  res.json({ review: detail, related });
});

app.post('/api/drilldown', (req: Request, res: Response) => {
  const result = vocPlatform.drillDown.query(
    store.cleanedReviews,
    store.aspectResults,
    req.body
  );
  res.json(result);
});

app.get('/api/aspects/dictionaries', (req: Request, res: Response) => {
  res.json(store.aspectDictionaries);
});

app.post('/api/aspects/dictionaries', (req: Request, res: Response) => {
  const dict = vocPlatform.aspect.dictionaryManager.create(req.body);
  res.json(dict);
});

app.put('/api/aspects/dictionaries/:id', (req: Request, res: Response) => {
  const dict = vocPlatform.aspect.dictionaryManager.update(req.params.id, req.body);
  if (!dict) {
    res.status(404).json({ error: '词典不存在' });
    return;
  }
  res.json(dict);
});

app.post('/api/aspects/dictionaries/:id/keywords', (req: Request, res: Response) => {
  const ok = vocPlatform.aspect.dictionaryManager.addKeyword(req.params.id, req.body);
  res.json({ success: ok });
});

app.post('/api/aspects/dictionaries/:id/sentiment-words', (req: Request, res: Response) => {
  const { word, type } = req.body;
  const ok = vocPlatform.aspect.dictionaryManager.addSentimentWord(req.params.id, word, type);
  res.json({ success: ok });
});

app.get('/api/topics', (req: Request, res: Response) => {
  const clusters = vocPlatform.topic.service.getClusters();
  const { hot, emerging } = req.query;
  let result = clusters;
  if (hot === 'true') result = vocPlatform.topic.service.getHotTopics(result);
  if (emerging === 'true') result = result.filter(c => c.isEmerging);
  res.json(result);
});

app.get('/api/topics/:id', (req: Request, res: Response) => {
  const cluster = vocPlatform.topic.service.getCluster(req.params.id);
  if (!cluster) {
    res.status(404).json({ error: '话题不存在' });
    return;
  }
  const reviews = cluster.reviewIds
    .map(rid => store.findReviewById(rid))
    .filter(Boolean)
    .slice(0, 20);
  res.json({ cluster, sampleReviews: reviews });
});

app.get('/api/topics/wordcloud', (req: Request, res: Response) => {
  const { productId, startDate, endDate, bySentiment } = req.query;
  let reviews = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);
  if (productId) reviews = reviews.filter(r => r.productId === productId as string);
  if (startDate) reviews = reviews.filter(r => formatDate(r.createdAt) >= (startDate as unknown as string));
  if (endDate) reviews = reviews.filter(r => formatDate(r.createdAt) <= (endDate as unknown as string));

  if (bySentiment === 'true') {
    res.json(vocPlatform.topic.service.generateWordCloudBySentiment(reviews, store.aspectResults));
  } else {
    res.json(vocPlatform.topic.service.generateWordCloud(reviews, 100));
  }
});

app.get('/api/trends/sentiment', (req: Request, res: Response) => {
  const {
    productId,
    startDate = daysAgo(30),
    endDate = formatDate(new Date())
  } = req.query;
  let reviews = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);
  if (productId) reviews = reviews.filter(r => r.productId === productId);

  const trend = vocPlatform.trend.sentiment.analyzeSentimentTrend(
    reviews, store.aspectResults,
    startDate as string, endDate as string
  );
  res.json(trend);
});

app.get('/api/trends/aspects', (req: Request, res: Response) => {
  const {
    productId,
    startDate = daysAgo(30),
    endDate = formatDate(new Date())
  } = req.query;
  let reviews = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);
  if (productId) reviews = reviews.filter(r => r.productId === productId);

  const trend = vocPlatform.trend.sentiment.analyzeAspectTrend(
    reviews, store.aspectResults,
    startDate as string, endDate as string
  );
  res.json(trend);
});

app.get('/api/trends/negative-reasons', (req: Request, res: Response) => {
  const { productId, topN = '10' } = req.query;
  let reviews = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);
  if (productId) reviews = reviews.filter(r => r.productId === productId);

  const reasons = vocPlatform.trend.sentiment.getTopNegativeReasons(
    reviews, store.aspectResults,
    parseInt(topN as string)
  );
  res.json(reasons);
});

app.get('/api/compare/competitor', (req: Request, res: Response) => {
  const { productIds } = req.query;
  const ids = typeof productIds === 'string' ? productIds.split(',') : [];
  const result = vocPlatform.trend.competitor.compare(
    store.cleanedReviews, store.aspectResults, ids
  );
  res.json(result);
});

app.get('/api/compare/versions', (req: Request, res: Response) => {
  const { versionA, versionB } = req.query;
  if (!versionA || !versionB) {
    res.status(400).json({ error: '需要 versionA 和 versionB 参数' });
    return;
  }
  const result = vocPlatform.trend.version.compareVersions(
    store.cleanedReviews, store.aspectResults,
    versionA as string, versionB as string
  );
  res.json(result);
});

app.get('/api/compare/quality-regressions', (req: Request, res: Response) => {
  const result = vocPlatform.trend.version.detectQualityRegression(
    store.cleanedReviews, store.aspectResults
  );
  res.json(result);
});

app.post('/api/alerts/run', async (req: Request, res: Response) => {
  const alerts = await vocPlatform.alert.runAllChecks(
    store.cleanedReviews,
    store.aspectResults,
    store.topicClusters,
    []
  );
  res.json({ count: alerts.length, alerts });
});

app.get('/api/alerts', (req: Request, res: Response) => {
  const { level, acknowledged } = req.query;
  const alerts = vocPlatform.alert.getAlerts(
    level as any,
    acknowledged !== undefined ? acknowledged === 'true' : undefined
  );
  res.json(alerts);
});

app.post('/api/alerts/:id/ack', (req: Request, res: Response) => {
  const alert = vocPlatform.alert.acknowledgeAlert(req.params.id);
  if (!alert) {
    res.status(404).json({ error: '告警不存在' });
    return;
  }
  res.json(alert);
});

app.get('/api/alerts/rules', (req: Request, res: Response) => {
  res.json(vocPlatform.alert.getRules());
});

app.put('/api/alerts/rules/:id', (req: Request, res: Response) => {
  const rule = vocPlatform.alert.updateRule(req.params.id, req.body);
  if (!rule) {
    res.status(404).json({ error: '规则不存在' });
    return;
  }
  res.json(rule);
});

app.post('/api/tickets', (req: Request, res: Response) => {
  const ticket = vocPlatform.ticket.create(req.body);
  res.json(ticket);
});

app.get('/api/tickets', (req: Request, res: Response) => {
  const tickets = vocPlatform.ticket.list(req.query as any);
  res.json(tickets);
});

app.get('/api/tickets/:id', (req: Request, res: Response) => {
  const ticket = vocPlatform.ticket.get(req.params.id);
  if (!ticket) {
    res.status(404).json({ error: '工单不存在' });
    return;
  }
  const reviews = vocPlatform.ticket.getTicketReviews(req.params.id);
  res.json({ ticket, reviews });
});

app.put('/api/tickets/:id/status', (req: Request, res: Response) => {
  const { status, comment, user } = req.body;
  const ticket = vocPlatform.ticket.updateStatus(req.params.id, status, comment, user);
  if (!ticket) {
    res.status(404).json({ error: '工单不存在' });
    return;
  }
  res.json(ticket);
});

app.put('/api/tickets/:id/assign', (req: Request, res: Response) => {
  const { assignee, comment } = req.body;
  const ticket = vocPlatform.ticket.assign(req.params.id, assignee, comment);
  if (!ticket) {
    res.status(404).json({ error: '工单不存在' });
    return;
  }
  res.json(ticket);
});

app.put('/api/tickets/:id/comments', (req: Request, res: Response) => {
  const { user, content } = req.body;
  const ticket = vocPlatform.ticket.addComment(req.params.id, user, content);
  if (!ticket) {
    res.status(404).json({ error: '工单不存在' });
    return;
  }
  res.json(ticket);
});

app.put('/api/tickets/:id/measures', (req: Request, res: Response) => {
  const ticket = vocPlatform.ticket.setImprovementMeasures(req.params.id, req.body.measures);
  if (!ticket) {
    res.status(404).json({ error: '工单不存在' });
    return;
  }
  res.json(ticket);
});

app.post('/api/tickets/:id/evaluate', (req: Request, res: Response) => {
  const ticket = vocPlatform.ticket.evaluateImprovementEffect(
    req.params.id,
    store.cleanedReviews,
    store.aspectResults
  );
  if (!ticket) {
    res.status(404).json({ error: '工单不存在或尚未完成' });
    return;
  }
  res.json(ticket);
});

app.post('/api/reports', async (req: Request, res: Response) => {
  const report = await vocPlatform.report.generate(req.body);
  res.json(report);
});

app.get('/api/reports', (req: Request, res: Response) => {
  res.json(vocPlatform.report.list());
});

app.get('/api/reports/:id', (req: Request, res: Response) => {
  const report = vocPlatform.report.get(req.params.id);
  if (!report) {
    res.status(404).json({ error: '报告不存在' });
    return;
  }
  res.json(report);
});

app.get('/api/reports/:id/export', (req: Request, res: Response) => {
  const report = vocPlatform.report.get(req.params.id);
  if (!report) {
    res.status(404).json({ error: '报告不存在' });
    return;
  }
  const { format = 'markdown' } = req.query;
  const exported = vocPlatform.report.export(report, { format: format as any });
  res.setHeader('Content-Type', exported.contentType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${encodeURIComponent(exported.filename)}"`
  );
  res.send(exported.content);
});

app.post('/api/seed', async (req: Request, res: Response) => {
  try {
    const { productCount = 3, reviewsPerProduct = 50 } = req.body;
    const platforms: types.Platform[] = ['jd', 'tmall', 'taobao', 'douyin', 'pdd'];

    for (let i = 0; i < productCount; i++) {
      const productId = `prod-seed-${Date.now()}-${i}`;
      const platform = platforms[i % platforms.length];
      await vocPlatform.data.importer.fetchReviews({
        platform,
        productId,
        pageSize: reviewsPerProduct
      });
    }

    const cleaned = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);
    vocPlatform.aspect.analyzer.analyze(cleaned);
    vocPlatform.topic.service.cluster(cleaned, store.aspectResults);
    await vocPlatform.alert.runAllChecks(
      cleaned, store.aspectResults, store.topicClusters, []
    );

    res.json({
      success: true,
      products: productCount,
      reviews: store.cleanedReviews.length
    });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🚀 VOC 用户之声分析平台 API 服务已启动`);
  console.log(`   地址: http://localhost:${PORT}`);
  console.log(`   健康检查: http://localhost:${PORT}/api/health\n`);
  console.log(`📚 主要 API 路由:`);
  console.log(`   POST /api/seed              - 填充示例数据`);
  console.log(`   POST /api/data/fetch        - 抓取/模拟评论`);
  console.log(`   POST /api/data/import       - 导入评论数据`);
  console.log(`   GET  /api/reviews           - 评论列表`);
  console.log(`   GET  /api/aspects/dictionaries - 方面词典`);
  console.log(`   GET  /api/topics            - 主题聚类`);
  console.log(`   GET  /api/topics/wordcloud  - 关键词云`);
  console.log(`   GET  /api/trends/sentiment  - 情感趋势`);
  console.log(`   GET  /api/trends/aspects    - 维度趋势`);
  console.log(`   GET  /api/trends/negative-reasons - 差评TOP原因`);
  console.log(`   GET  /api/compare/competitor - 竞品对比`);
  console.log(`   GET  /api/compare/versions  - 版本批次对比`);
  console.log(`   POST /api/alerts/run        - 运行告警检测`);
  console.log(`   GET  /api/alerts            - 告警列表`);
  console.log(`   POST /api/tickets           - 创建整改工单`);
  console.log(`   GET  /api/tickets           - 工单列表`);
  console.log(`   POST /api/reports           - 生成VOC报告`);
  console.log(`   GET  /api/reports/:id/export - 导出报告\n`);
});
