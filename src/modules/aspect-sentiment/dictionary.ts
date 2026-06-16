import { AspectDictionary } from '../../types';
import { store } from '../../common/store';
import { generateId, formatDateTime } from '../../common/utils';

export function createDefaultDictionaries(): AspectDictionary[] {
  return [
    {
      id: generateId(),
      name: 'logistics',
      displayName: '物流',
      category: 'service',
      keywords: [
        { word: '物流', weight: 1.0, synonyms: ['快递', '配送', '发货', '送货', '运输'] },
        { word: '速度', weight: 0.8, synonyms: ['快', '慢', '及时', '准时'] },
        { word: '包装', weight: 0.8, synonyms: ['包裹', '箱子', '完好', '破损'] }
      ],
      positiveWords: ['快', '好', '及时', '准时', '完好', '给力', '迅速', '棒'],
      negativeWords: ['慢', '差', '慢', '破损', '丢件', '延误', '久', '垃圾'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    },
    {
      id: generateId(),
      name: 'quality',
      displayName: '质量',
      category: 'product',
      keywords: [
        { word: '质量', weight: 1.0, synonyms: ['品质', '做工', '材质', '用料'] },
        { word: '耐用', weight: 0.8, synonyms: ['结实', '牢固', '坚固', '经用'] },
        { word: '做工', weight: 0.8, synonyms: ['工艺', '精细', '粗糙', '细节'] },
        { word: '坏', weight: 0.9, synonyms: ['坏了', '故障', '损坏', '不能用'] }
      ],
      positiveWords: ['好', '棒', '不错', '优秀', '精细', '结实', '耐用', '可靠'],
      negativeWords: ['差', '坏', '差', '粗糙', '劣质', '垃圾', '差', '故障'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    },
    {
      id: generateId(),
      name: 'price',
      displayName: '价格',
      category: 'product',
      keywords: [
        { word: '价格', weight: 1.0, synonyms: ['价钱', '价位', '多少钱', '售价'] },
        { word: '性价比', weight: 1.0, synonyms: ['值', '划算', '实惠', '便宜'] },
        { word: '贵', weight: 0.8, synonyms: ['贵了', '贵', '不值', '高'] },
        { word: '便宜', weight: 0.8, synonyms: ['廉价', '低价', '实惠'] }
      ],
      positiveWords: ['便宜', '划算', '值', '实惠', '超值', '性价比高', '不贵'],
      negativeWords: ['贵', '不值', '坑', '贵了', '降价', '亏'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    },
    {
      id: generateId(),
      name: 'appearance',
      displayName: '外观',
      category: 'product',
      keywords: [
        { word: '外观', weight: 1.0, synonyms: ['颜值', '样子', '设计', '外形'] },
        { word: '好看', weight: 0.8, synonyms: ['漂亮', '美观', '精致', '时尚'] },
        { word: '颜色', weight: 0.6, synonyms: ['色彩', '配色'] },
        { word: '手感', weight: 0.7, synonyms: ['质感', '触感'] }
      ],
      positiveWords: ['好看', '漂亮', '精致', '时尚', '美观', '大气', '有质感'],
      negativeWords: ['丑', '难看', '粗糙', '廉价感', '塑料感'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    },
    {
      id: generateId(),
      name: 'service',
      displayName: '客服',
      category: 'service',
      keywords: [
        { word: '客服', weight: 1.0, synonyms: ['售后', '服务', '工作人员', '商家'] },
        { word: '态度', weight: 0.9, synonyms: ['耐心', '热情', '冷漠', '不耐烦'] },
        { word: '回复', weight: 0.8, synonyms: ['响应', '处理', '解决'] }
      ],
      positiveWords: ['好', '热情', '耐心', '及时', '专业', '满意', '贴心'],
      negativeWords: ['差', '冷漠', '慢', '不回复', '敷衍', '垃圾', '不专业'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    },
    {
      id: generateId(),
      name: 'battery',
      displayName: '续航',
      category: 'product',
      keywords: [
        { word: '续航', weight: 1.0, synonyms: ['电池', '电量', '待机', '耐用'] },
        { word: '充电', weight: 0.8, synonyms: ['快充', '充电速度', '闪充'] },
        { word: '耗电', weight: 0.9, synonyms: ['费电', '掉电', '不耐用'] }
      ],
      positiveWords: ['持久', '耐用', '长', '快', '给力', '满意', '不错'],
      negativeWords: ['短', '差', '耗电快', '不耐用', '慢', '垃圾'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    },
    {
      id: generateId(),
      name: 'performance',
      displayName: '性能',
      category: 'product',
      keywords: [
        { word: '性能', weight: 1.0, synonyms: ['速度', '流畅', '卡顿', '反应'] },
        { word: '发热', weight: 0.9, synonyms: ['发烫', '过热', '温度高'] },
        { word: '系统', weight: 0.7, synonyms: ['流畅', '卡顿', '体验'] }
      ],
      positiveWords: ['流畅', '快', '好', '稳定', '给力', '不错', '丝滑'],
      negativeWords: ['卡', '慢', '卡顿', '发热', '烫', '死机', '垃圾'],
      enabled: true,
      createdAt: formatDateTime(new Date()),
      updatedAt: formatDateTime(new Date())
    }
  ];
}

export class AspectDictionaryManager {
  list(): AspectDictionary[] {
    return store.aspectDictionaries.filter(d => d.enabled);
  }

  all(): AspectDictionary[] {
    return store.aspectDictionaries;
  }

  get(id: string): AspectDictionary | undefined {
    return store.aspectDictionaries.find(d => d.id === id);
  }

  getByName(name: string): AspectDictionary | undefined {
    return store.aspectDictionaries.find(d => d.name === name);
  }

  create(dict: Omit<AspectDictionary, 'id' | 'createdAt' | 'updatedAt'>): AspectDictionary {
    const now = formatDateTime(new Date());
    const newDict: AspectDictionary = {
      ...dict,
      id: generateId(),
      createdAt: now,
      updatedAt: now
    };
    store.aspectDictionaries.push(newDict);
    return newDict;
  }

  update(id: string, updates: Partial<AspectDictionary>): AspectDictionary | undefined {
    const idx = store.aspectDictionaries.findIndex(d => d.id === id);
    if (idx < 0) return undefined;
    store.aspectDictionaries[idx] = {
      ...store.aspectDictionaries[idx],
      ...updates,
      updatedAt: formatDateTime(new Date())
    };
    return store.aspectDictionaries[idx];
  }

  remove(id: string): boolean {
    const idx = store.aspectDictionaries.findIndex(d => d.id === id);
    if (idx < 0) return false;
    store.aspectDictionaries.splice(idx, 1);
    return true;
  }

  addKeyword(dictId: string, keyword: { word: string; weight: number; synonyms?: string[] }): boolean {
    const dict = this.get(dictId);
    if (!dict) return false;
    dict.keywords.push(keyword);
    dict.updatedAt = formatDateTime(new Date());
    return true;
  }

  addSentimentWord(dictId: string, word: string, type: 'positive' | 'negative'): boolean {
    const dict = this.get(dictId);
    if (!dict) return false;
    if (type === 'positive') {
      if (!dict.positiveWords.includes(word)) dict.positiveWords.push(word);
    } else {
      if (!dict.negativeWords.includes(word)) dict.negativeWords.push(word);
    }
    dict.updatedAt = formatDateTime(new Date());
    return true;
  }

  initializeDefaults(): void {
    if (store.aspectDictionaries.length === 0) {
      store.aspectDictionaries = createDefaultDictionaries();
    }
  }
}

export const aspectDictionaryManager = new AspectDictionaryManager();
