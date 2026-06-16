import { RawReview, CleanedReview, Platform, DataSource } from '../../types';
import { adapterFactory } from './adapters';
import { CleanPipeline } from './cleaning';
import { store } from '../../common/store';
import { formatDateTime, generateId } from '../../common/utils';

export interface ImportOptions {
  platform: Platform;
  skipCleaning?: boolean;
  dedupEnabled?: boolean;
}

export interface FetchOptions {
  platform: Platform;
  productId: string;
  pageSize?: number;
  maxPages?: number;
  startDate?: string;
  endDate?: string;
}

export class DataImporter {
  private cleanPipeline: CleanPipeline;

  constructor(cleanPipeline?: CleanPipeline) {
    this.cleanPipeline = cleanPipeline || new CleanPipeline();
  }

  importRawData(rawData: any[], options: ImportOptions): { raw: RawReview[]; cleaned: CleanedReview[] } {
    const adapter = adapterFactory.get(options.platform);
    const rawReviews = adapter.batchNormalize(rawData);

    for (const r of rawReviews) {
      store.upsert(store.rawReviews, r);
    }

    if (options.skipCleaning) {
      return { raw: rawReviews, cleaned: [] };
    }

    const cleaned = this.cleanPipeline.processBatch(rawReviews);
    for (const c of cleaned) {
      store.upsert(store.cleanedReviews, c);
    }

    return { raw: rawReviews, cleaned };
  }

  importFromFile(content: string, format: 'json' | 'csv' = 'json', options: ImportOptions): { raw: RawReview[]; cleaned: CleanedReview[] } {
    let rawData: any[];

    if (format === 'json') {
      try {
        const parsed = JSON.parse(content);
        rawData = Array.isArray(parsed) ? parsed : parsed.reviews || parsed.data || [];
      } catch (e) {
        throw new Error('JSON 解析失败');
      }
    } else {
      rawData = this.parseCSV(content);
    }

    return this.importRawData(rawData, options);
  }

  private parseCSV(content: string): any[] {
    const lines = content.split('\n').filter(l => l.trim());
    if (lines.length === 0) return [];

    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
    const result: any[] = [];

    for (let i = 1; i < lines.length; i++) {
      const values = this.parseCSVLine(lines[i]);
      const obj: any = {};
      headers.forEach((h, idx) => {
        obj[h] = values[idx] || '';
      });
      result.push(obj);
    }

    return result;
  }

  private parseCSVLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (const ch of line) {
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result.map(v => v.trim());
  }

  async fetchReviews(options: FetchOptions): Promise<{ raw: RawReview[]; cleaned: CleanedReview[] }> {
    const mockReviews = this.generateMockReviews(options);
    return this.importRawData(mockReviews, { platform: options.platform });
  }

  private generateMockReviews(options: FetchOptions): any[] {
    const sampleContents = [
      '物流很快，包装完好，商品质量不错，值得购买！',
      '用了几天感觉续航一般，充满电只能用4小时左右',
      '外观很漂亮，就是价格有点贵了，性价比不高',
      '客服态度很好，问题都及时解答了，非常满意',
      '质量太差了，用了一周就坏了，申请退货中',
      '东西挺好的，发货快，物流也给力，好评！',
      '外观设计不错，但做工有点粗糙，细节处理不好',
      '比实体店便宜，正品保证，下次还会再来',
      '续航很给力，充一次电能用一整天，满意',
      '价格实惠，质量也不错，性价比很高',
      '客服半天不回复，售后服务太差了',
      '包装很精致，送人很有面子，朋友很喜欢',
      '物流太慢了，等了快一周才收到',
      '外观时尚，手感不错，就是重量有点重',
      '质量很好，用了两个月没有任何问题',
      '这个价格能买到这样的质量，值了！',
      '续航不行，半天就没电了，出门得带充电宝',
      '客服很有耐心，一步步教我怎么用，感谢',
      '做工精细，没有毛刺，大品牌就是不一样',
      '降价太快了，刚买完就降了50块，郁闷',
      '收到货发现有划痕，客服说不影响使用，无语',
      '屏幕显示清晰，色彩鲜艳，看视频很爽',
      '电池续航超出预期，重度使用一天没问题',
      '按键手感偏硬，按起来有点费劲',
      '系统流畅，没有卡顿，用着很舒服',
      '发热有点严重，玩游戏半小时就烫手',
      '拍照效果一般，夜景噪点太多',
      '音质不错，低音效果很好',
      '内存太小了，装几个软件就满了',
      '信号不太好，在电梯里经常断网'
    ];

    const reviews: any[] = [];
    const count = options.pageSize || 30;

    for (let i = 0; i < count; i++) {
      const content = sampleContents[Math.floor(Math.random() * sampleContents.length)];
      const isNegative = content.includes('差') || content.includes('慢') || content.includes('不好') || content.includes('不行') || content.includes('郁闷') || content.includes('无语') || content.includes('严重') || content.includes('一般') || content.includes('太小');
      const rating = isNegative ? (Math.random() < 0.5 ? 1 : 2) : (Math.random() < 0.7 ? 5 : 4);

      const date = new Date();
      date.setDate(date.getDate() - Math.floor(Math.random() * 30));

      reviews.push({
        id: generateId(),
        productId: options.productId,
        productName: '测试商品-' + options.productId,
        productVersion: ['v1.0', 'v2.0', 'v2.1', 'v3.0'][Math.floor(Math.random() * 4)],
        productBatch: ['2024A', '2024B', '2024C'][Math.floor(Math.random() * 3)],
        userId: 'u' + Math.random().toString(36).substring(2, 10),
        userName: '用户' + Math.floor(Math.random() * 10000),
        rating,
        content,
        createdAt: formatDateTime(date),
        likes: Math.floor(Math.random() * 50),
        replies: Math.floor(Math.random() * 10)
      });
    }

    return reviews;
  }

  registerDataSource(source: DataSource): DataSource {
    source.id = source.id || generateId();
    return store.upsert(store.dataSources, source);
  }

  getDataSources(): DataSource[] {
    return store.dataSources;
  }
}
