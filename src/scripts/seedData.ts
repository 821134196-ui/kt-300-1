import { vocPlatform } from '../modules';
import { store } from '../common/store';
import { daysAgo, formatDate, formatDateTime } from '../common/utils';

async function main() {
  console.log('🌱 开始填充 VOC 平台示例数据...\n');

  await vocPlatform.initialize();

  const products = [
    { id: 'prod-001', name: '智能手机 Pro Max', platform: 'jd' as const },
    { id: 'prod-002', name: '无线蓝牙耳机 Air', platform: 'tmall' as const },
    { id: 'prod-003', name: '智能手表 Series 5', platform: 'douyin' as const },
    { id: 'prod-004', name: '竞品品牌旗舰手机', platform: 'jd' as const },
    { id: 'prod-005', name: '竞品品牌高端耳机', platform: 'tmall' as const }
  ];

  for (const product of products) {
    console.log(`  📦 处理商品: ${product.name} (${product.id})`);
    const result = await vocPlatform.data.importer.fetchReviews({
      platform: product.platform,
      productId: product.id,
      pageSize: 60
    });
    console.log(`    - 导入原始评论: ${result.raw.length}`);
    console.log(`    - 清洗后评论: ${result.cleaned.length}`);
  }

  const cleanedReviews = store.cleanedReviews.filter(r => !r.isSpam && !r.isDuplicate);
  const aspectResults = vocPlatform.aspect.analyzer.analyze(cleanedReviews);
  console.log(`\n  🎯 方面情感分析完成: ${aspectResults.length} 条`);

  const clusters = vocPlatform.topic.service.cluster(cleanedReviews, aspectResults);
  console.log(`  🔍 主题聚类完成: ${clusters.length} 个话题`);

  const hotTopics = vocPlatform.topic.service.getHotTopics(clusters, 5);
  console.log(`  🔥 热点话题: ${hotTopics.map(t => t.name).join(', ')}`);

  const startDate = daysAgo(30);
  const endDate = formatDate(new Date());

  const trend = vocPlatform.trend.sentiment.analyzeSentimentTrend(
    cleanedReviews, aspectResults, startDate, endDate
  );
  console.log(`  📊 情感趋势分析: ${trend.length} 天数据`);

  const negativeReasons = vocPlatform.trend.sentiment.getTopNegativeReasons(
    cleanedReviews, aspectResults, 5
  );
  console.log(`  ⚠️  TOP差评原因: ${negativeReasons.map(r => r.reason).join(', ')}`);

  const ownProducts = ['prod-001', 'prod-002', 'prod-003'];
  const competitorProducts = ['prod-004', 'prod-005'];
  const compareResult = vocPlatform.trend.competitor.compare(
    cleanedReviews, aspectResults, [...ownProducts, ...competitorProducts]
  );
  console.log(`  🆚 竞品对比完成: ${compareResult.length} 款商品`);

  const versions = ['v1.0', 'v2.0', 'v2.1', 'v3.0'];
  const versionCompare = vocPlatform.trend.version.compareVersions(
    cleanedReviews, aspectResults, versions[0], versions[3]
  );
  console.log(`  🔄 版本对比 ${versionCompare.versionA} -> ${versionCompare.versionB}:`);
  console.log(`    - 整体差异: ${versionCompare.overallDiff > 0 ? '+' : ''}${versionCompare.overallDiff}%`);
  console.log(`    - 质量回归维度: ${versionCompare.regressionAspects.join(', ') || '无'}`);

  const currentClusters = clusters;
  const historicalClusters: typeof clusters = [];
  const alerts = await vocPlatform.alert.runAllChecks(
    cleanedReviews, aspectResults, currentClusters, historicalClusters
  );
  console.log(`  🚨 告警检测: ${alerts.length} 条告警`);
  for (const alert of alerts) {
    console.log(`    - [${alert.level.toUpperCase()}] ${alert.title}`);
  }

  const sampleAlert = alerts[0];
  if (sampleAlert) {
    const ticket = vocPlatform.ticket.create({
      alertId: sampleAlert.id,
      title: `【整改】${sampleAlert.title}`,
      description: sampleAlert.description,
      assignee: 'zhang.quality',
      priority: sampleAlert.level === 'critical' ? 'urgent' : 'high'
    });
    console.log(`\n  📋 已创建整改工单: ${ticket.id}`);

    vocPlatform.ticket.updateStatus(ticket.id, 'processing', '开始根因分析', 'zhang.quality');
    vocPlatform.ticket.setImprovementMeasures(ticket.id, '1. 优化生产质检流程 2. 加强供应商来料检验 3. 增加老化测试环节');
  }

  const report = await vocPlatform.report.generate({
    type: 'weekly',
    productIds: ownProducts,
    startDate: daysAgo(7),
    endDate: formatDate(new Date())
  });
  console.log(`\n  📄 VOC报告已生成: ${report.id}`);
  console.log(`    - 评论总数: ${report.summary.totalReviews}`);
  console.log(`    - 好评率: ${report.summary.positiveRate}%`);
  console.log(`    - 差评率: ${report.summary.negativeRate}%`);
  console.log(`    - 改进建议: ${report.improvementSuggestions.length} 条`);

  const markdown = vocPlatform.report.export(report, { format: 'markdown' });
  console.log(`\n  💾 Markdown报告已生成: ${markdown.filename}`);

  console.log('\n✅ 示例数据填充完成！\n');
  console.log(`📊 数据概览:`);
  console.log(`  - 商品数: ${new Set(store.cleanedReviews.map(r => r.productId)).size}`);
  console.log(`  - 原始评论: ${store.rawReviews.length}`);
  console.log(`  - 清洗后评论: ${store.cleanedReviews.length}`);
  console.log(`  - 方面分析结果: ${store.aspectResults.length}`);
  console.log(`  - 主题聚类: ${store.topicClusters.length}`);
  console.log(`  - 告警: ${store.alerts.length}`);
  console.log(`  - 整改工单: ${store.tickets.length}`);
  console.log(`  - VOC报告: ${store.reports.length}`);
}

main().catch(console.error);
