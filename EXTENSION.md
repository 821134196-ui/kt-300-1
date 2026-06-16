# VOC 平台扩展点指南

本平台采用模块化架构，各模块之间通过清晰的接口解耦，支持无侵入式扩展。本文档详细说明如何新增**评价方面**和**分析模型**，以及其他可扩展点。

---

## 一、新增评价方面 (Aspect)

评价方面是 VOC 分析的核心维度，如「物流」「质量」「价格」等。通过词典管理器可动态配置。

### 方式一：通过 API 动态添加（无需改代码）

```bash
# POST /api/aspects/dictionaries
{
  "name": "camera",
  "displayName": "拍照",
  "category": "product",
  "keywords": [
    { "word": "拍照", "weight": 1.0, "synonyms": ["照相", "摄影", "拍摄"] },
    { "word": "镜头", "weight": 0.8, "synonyms": ["摄像头", "主摄"] },
    { "word": "像素", "weight": 0.7 },
    { "word": "夜景", "weight": 0.7, "synonyms": ["夜拍"] }
  ],
  "positiveWords": ["清晰", "好看", "锐利", "通透", "色彩好", "出片"],
  "negativeWords": ["模糊", "噪点", "偏色", "虚", "糊", "鬼影"],
  "enabled": true
}
```

### 方式二：代码中添加默认词典

编辑 `src/modules/aspect-sentiment/dictionary.ts` 中的 `createDefaultDictionaries()` 函数，添加新的 `AspectDictionary` 对象：

```typescript
// 示例：新增「拍照」方面
{
  id: generateId(),
  name: 'camera',           // 唯一标识，英文
  displayName: '拍照',       // 展示名称，中文
  category: 'product',       // 分类：product / service
  keywords: [
    { word: '拍照', weight: 1.0, synonyms: ['照相', '摄影', '拍摄'] },
    { word: '镜头', weight: 0.8, synonyms: ['摄像头'] }
  ],
  positiveWords: ['清晰', '好看', '锐利', '出片'],
  negativeWords: ['模糊', '噪点', '偏色', '糊'],
  enabled: true,
  createdAt: formatDateTime(new Date()),
  updatedAt: formatDateTime(new Date())
}
```

### 方式三：为已有词典追加关键词/情感词

```bash
# 追加关键词
# POST /api/aspects/dictionaries/{dictId}/keywords
{ "word": "自拍", "weight": 0.6, "synonyms": ["自拍照"] }

# 追加正面情感词
# POST /api/aspects/dictionaries/{dictId}/sentiment-words
{ "word": "大片感", "type": "positive" }
```

---

## 二、新增情感分析模型 (Sentiment Model)

情感模型负责从评论中抽取方面并判断情感极性。平台使用**注册模式**，可随时替换或新增模型。

### 步骤 1：实现 `SentimentModel` 接口

```typescript
// src/modules/aspect-sentiment/models/MyMLModel.ts
import { CleanedReview, AspectSentimentResult, AspectHit } from '../../../types';
import { generateId, clamp, round } from '../../../common/utils';
import { SentimentModel } from '../sentimentModel';

export class MyMLSentimentModel implements SentimentModel {
  id = 'ml-sentiment-v1';
  name = '机器学习情感模型';

  async analyze(review: CleanedReview): Promise<AspectSentimentResult> {
    const text = review.cleanContent;

    // 1. 调用你训练好的模型 / 外部 API
    const predictions = await this.callMLService(text);

    // 2. 将预测结果转换为标准格式
    const aspects: AspectHit[] = predictions.map(p => ({
      aspect: p.aspect,
      displayName: p.displayName,
      polarity: p.polarity,
      intensity: round(clamp(p.intensity, 0, 1), 2),
      keyword: p.keyword,
      snippet: p.snippet,
      startIndex: p.start,
      endIndex: p.end,
      confidence: round(clamp(p.confidence, 0, 1), 2)
    }));

    // 3. 计算整体情感
    const { overallSentiment, overallIntensity, overallConfidence } =
      this.calcOverall(aspects, review.rating);

    return {
      reviewId: review.id,
      overallSentiment,
      overallIntensity,
      overallConfidence,
      aspects
    };
  }

  async analyzeBatch(reviews: CleanedReview[]): Promise<AspectSentimentResult[]> {
    // 可做批量优化
    return Promise.all(reviews.map(r => this.analyze(r)));
  }

  private async callMLService(text: string) {
    // TODO: 调用你自己的模型服务
    // 例如 BERT / RoBERTa / ChatGPT API 等
    return [];
  }

  private calcOverall(aspects: AspectHit[], rating: number) {
    // 参考 DictionaryBasedSentimentModel 的实现
  }
}
```

### 步骤 2：注册模型并可选设为默认

```typescript
// 在入口处（如 server/index.ts 或 modules/index.ts）
import { sentimentModelRegistry } from '../modules/aspect-sentiment';
import { MyMLSentimentModel } from '../modules/aspect-sentiment/models/MyMLModel';

// 注册
const myModel = new MyMLSentimentModel();
sentimentModelRegistry.register(myModel);

// 可选：设为默认模型（替代内置的词典规则模型）
sentimentModelRegistry.setDefault(myModel.id);
```

### 步骤 3：使用时指定模型

```typescript
// 分析时传 modelId 参数
const results = aspectSentimentAnalyzer.analyze(reviews, 'ml-sentiment-v1');
```

---

## 三、新增主题聚类模型 (Topic Model)

与情感模型相同的注册模式。

### 实现 `TopicModel` 接口

```typescript
// src/modules/topic-clustering/models/MyLDAModel.ts
import { CleanedReview, TopicCluster, AspectSentimentResult } from '../../../types';
import { TopicModel } from '../topicModel';

export class LDATopicModel implements TopicModel {
  id = 'lda-topic-v1';
  name = 'LDA 主题模型';

  cluster(
    reviews: CleanedReview[],
    aspectResults: AspectSentimentResult[]
  ): TopicCluster[] {
    // 1. 调用 LDA / BERTopic 等聚类算法
    // 2. 将结果转为 TopicCluster[] 格式
    // 3. 每个 cluster 包含：id、name、keywords、reviewIds、sentiment 等
    return [];
  }
}

// 注册
import { topicModelRegistry } from '../modules/topic-clustering';
topicModelRegistry.register(new LDATopicModel());
```

---

## 四、新增数据平台适配器 (Platform Adapter)

支持接入淘宝/京东/拼多多之外的新平台（如苏宁、国美、自有商城等）。

### 步骤

```typescript
// src/modules/data-ingestion/adapters.ts 中，或新建文件
import { PlatformAdapter, Platform, RawReview } from '../../types';
import { generateId } from '../../common/utils';

export class SuningAdapter implements PlatformAdapter {
  platform: Platform = 'taobao'; // 如需扩展 Platform 类型，修改 types/index.ts

  normalize(raw: any): RawReview {
    return {
      id: raw.reviewId || generateId(),
      platform: 'taobao',       // 或在 Platform 类型中新增 'suning'
      productId: raw.commodityId,
      productName: raw.commodityName,
      userId: raw.memberId,
      userName: raw.memberName,
      rating: raw.score || 5,
      content: raw.content,
      createdAt: raw.publishTime || new Date().toISOString(),
      likes: raw.pointCount,
      metadata: raw
    };
  }

  batchNormalize(rawList: any[]): RawReview[] {
    return rawList.map(r => this.normalize(r));
  }
}

// 注册
import { adapterFactory } from '../modules/data-ingestion';
adapterFactory.register(new SuningAdapter());
```

如果 `Platform` 类型不包含你的平台，在 `src/types/index.ts` 中修改：
```typescript
export type Platform = 'taobao' | 'jd' | 'pdd' | 'tmall' | 'douyin' | 'xiaohongshu' | 'suning';
//                                                                           ^^^^^^^^^ 新增
```

---

## 五、新增告警通知渠道 (Alert Notifier)

内置了 `ConsoleNotifier`，可扩展邮件、短信、钉钉、Webhook 等渠道。

```typescript
import { AlertNotification, Alert, AlertRule } from '../modules/alert/alertService';
import { alertService } from '../modules/alert';

export class DingTalkNotifier implements AlertNotification {
  private webhookUrl: string;

  constructor(webhookUrl: string) {
    this.webhookUrl = webhookUrl;
  }

  async send(alert: Alert, channels: AlertRule['notifyChannels']): Promise<boolean> {
    if (!channels.includes('webhook')) return false;

    const payload = {
      msgtype: 'markdown',
      markdown: {
        title: `[${alert.level.toUpperCase()}] ${alert.title}`,
        text: `### VOC 告警\n**级别**：${alert.level}\n**描述**：${alert.description}`
      }
    };

    await fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    return true;
  }
}

// 注册
alertService.registerNotifier('dingtalk', new DingTalkNotifier('https://oapi.dingtalk.com/robot/send?access_token=xxx'));
```

---

## 六、新增数据清洗步骤 (Clean Step)

`CleanPipeline` 支持插入自定义清洗步骤。

```typescript
import { CleanStep, CleanContext, defaultCleanPipeline } from '../modules/data-ingestion';
import { RawReview, CleanedReview } from '../types';

class EmojiCleanStep implements CleanStep {
  name = 'emoji-remover';

  process(review: RawReview, context: CleanContext): CleanedReview {
    // 此处拿到的是经过之前步骤处理后的 cleaned review
    // 可从 context 拿到已清洗的结果
    return {
      ...(review as any),
      cleanContent: (review.content || '').replace(/[\u{1F300}-\u{1F9FF}]/gu, ''),
    } as CleanedReview;
  }
}

// 插入到流水线
defaultCleanPipeline.addStep(new EmojiCleanStep());
```

---

## 七、模型配置表驱动（可配置化）

如果需要从数据库/配置中心加载模型，可通过 `ModelConfig` 驱动：

```typescript
// 1. 在 store.modelConfigs 中插入配置
store.modelConfigs.push({
  id: 'external-bert',
  name: 'BERT 外部服务',
  type: 'sentiment',
  provider: 'external',
  endpoint: 'http://ml.internal/v1/sentiment',
  apiKey: 'xxxx',
  params: { timeout: 5000, batchSize: 32 },
  enabled: true,
  priority: 10
});

// 2. 利用配置自动加载（需写一个小的加载器）
function loadModelsFromConfig() {
  for (const config of store.modelConfigs) {
    if (config.type === 'sentiment' && config.enabled) {
      const model = new ExternalSentimentModel(config);
      sentimentModelRegistry.register(model);
    }
  }
}
```

---

## 八、模块架构总览

```
vocPlatform (入口门面)
├── data (数据接入清洗层)
│   ├── importer        - DataImporter：导入/抓取
│   ├── cleanPipeline   - CleanPipeline：清洗流水线（可 addStep）
│   └── adapterFactory  - 平台适配器工厂（可 register）
│
├── aspect (方面情感层)
│   ├── analyzer           - AspectSentimentAnalyzer：调度器
│   ├── modelRegistry      - SentimentModelRegistry：模型注册（可 register/setDefault）
│   └── dictionaryManager  - AspectDictionaryManager：词典管理（可 CRUD）
│
├── topic (主题聚类层)
│   ├── service        - TopicClusteringService：服务
│   └── modelRegistry  - TopicModelRegistry：模型注册
│
├── trend (趋势对比层)
│   ├── sentiment   - TrendAnalysisService：情感/维度趋势、差评原因
│   ├── competitor  - CompetitorAnalysisService：竞品对比
│   └── version     - VersionBatchAnalysisService：版本/批次对比、质量回归
│
├── alert (预警层)
│   └── alertService  - AlertService：规则+检测+通知
│
├── drillDown (下钻闭环层)
│   ├── drillDownService  - 指标查询、下钻筛选
│   └── ticketService     - 整改工单 CRUD、指派、效果评估
│
└── report (报告层)
    └── vocReportService  - VOC 报告生成 + 改进建议 + 多格式导出
```

---

## 九、关键扩展点速查表

| 扩展需求 | 接口/类 | 注册入口 | 文件位置 |
|---------|---------|---------|---------|
| 新增评价方面 | `AspectDictionary` | `dictionaryManager.create()` | `aspect-sentiment/dictionary.ts` |
| 新增情感模型 | `SentimentModel` | `sentimentModelRegistry.register()` | `aspect-sentiment/sentimentModel.ts` |
| 新增聚类模型 | `TopicModel` | `topicModelRegistry.register()` | `topic-clustering/topicModel.ts` |
| 新增平台适配 | `PlatformAdapter` | `adapterFactory.register()` | `data-ingestion/adapters.ts` |
| 新增清洗步骤 | `CleanStep` | `cleanPipeline.addStep()` | `data-ingestion/cleaning.ts` |
| 新增通知渠道 | `AlertNotification` | `alertService.registerNotifier()` | `alert/alertService.ts` |
| 新增告警规则 | `AlertRule` | `alertService.updateRule()` | `alert/alertService.ts` |
| 新增报告模板 | 直接扩展 `export()` | 无需注册 | `report/reportService.ts` |

每个扩展点都符合**开闭原则**：对扩展开放，对修改关闭。无需改动现有代码即可接入新能力。
