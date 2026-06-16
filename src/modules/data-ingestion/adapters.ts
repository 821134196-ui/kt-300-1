import { Platform, RawReview } from '../../types';
import { generateId } from '../../common/utils';

export interface PlatformAdapter {
  platform: Platform;
  normalize(raw: any): RawReview;
  batchNormalize(rawList: any[]): RawReview[];
}

export class TaobaoAdapter implements PlatformAdapter {
  platform: Platform = 'taobao';

  normalize(raw: any): RawReview {
    return {
      id: raw.id || generateId(),
      platform: 'taobao',
      productId: raw.itemId || raw.productId,
      productName: raw.itemTitle || raw.productName,
      productVersion: raw.skuInfo,
      userId: raw.userId || raw.nick,
      userName: raw.displayUserNick,
      rating: raw.rate ?? raw.star ?? 5,
      content: raw.rateContent || raw.content,
      title: raw.title,
      images: raw.pics,
      createdAt: raw.rateDate || raw.createTime || new Date().toISOString(),
      likes: raw.useful,
      replies: raw.reply,
      orderInfo: {
        sku: raw.auctionSku
      },
      metadata: raw
    };
  }

  batchNormalize(rawList: any[]): RawReview[] {
    return rawList.map(r => this.normalize(r));
  }
}

export class JDAdapter implements PlatformAdapter {
  platform: Platform = 'jd';

  normalize(raw: any): RawReview {
    return {
      id: raw.id || generateId(),
      platform: 'jd',
      productId: raw.skuId || raw.productId,
      productName: raw.referenceName || raw.productName,
      userId: raw.userClient || raw.pin,
      userName: raw.nickname,
      rating: raw.score || raw.star || 5,
      content: raw.content || raw.comment,
      title: raw.title,
      images: raw.images,
      createdAt: raw.creationTime || raw.createTime || new Date().toISOString(),
      likes: raw.usefulVoteCount,
      replies: raw.replyCount,
      orderInfo: {
        orderId: raw.orderId,
        sku: raw.productColor + ' ' + raw.productSize
      },
      metadata: raw
    };
  }

  batchNormalize(rawList: any[]): RawReview[] {
    return rawList.map(r => this.normalize(r));
  }
}

export class PDDAdapter implements PlatformAdapter {
  platform: Platform = 'pdd';

  normalize(raw: any): RawReview {
    return {
      id: raw.id || generateId(),
      platform: 'pdd',
      productId: raw.goodsId || raw.productId,
      productName: raw.goodsName || raw.productName,
      userId: raw.userId,
      userName: raw.userName,
      rating: raw.rating || raw.star || 5,
      content: raw.content || raw.comment,
      title: raw.title,
      images: raw.images,
      createdAt: raw.createdAt || raw.time || new Date().toISOString(),
      likes: raw.likeCount,
      orderInfo: {
        sku: raw.spec
      },
      metadata: raw
    };
  }

  batchNormalize(rawList: any[]): RawReview[] {
    return rawList.map(r => this.normalize(r));
  }
}

export class DouyinAdapter implements PlatformAdapter {
  platform: Platform = 'douyin';

  normalize(raw: any): RawReview {
    return {
      id: raw.id || raw.comment_id || generateId(),
      platform: 'douyin',
      productId: raw.product_id || raw.itemId,
      productName: raw.productName,
      userId: raw.user_id || raw.sec_uid,
      userName: raw.nickname,
      rating: raw.rating ?? raw.star_rating ?? 5,
      content: raw.text || raw.content,
      title: raw.title,
      images: raw.images,
      createdAt: raw.create_time || raw.comment_time || new Date().toISOString(),
      likes: raw.digg_count || raw.like_count,
      replies: raw.reply_comment_total,
      metadata: raw
    };
  }

  batchNormalize(rawList: any[]): RawReview[] {
    return rawList.map(r => this.normalize(r));
  }
}

export class GenericAdapter implements PlatformAdapter {
  platform: Platform;

  constructor(platform: Platform) {
    this.platform = platform;
  }

  normalize(raw: any): RawReview {
    return {
      id: raw.id || generateId(),
      platform: this.platform,
      productId: raw.productId,
      productName: raw.productName,
      productVersion: raw.productVersion,
      productBatch: raw.productBatch,
      userId: raw.userId || raw.user || 'anonymous',
      userName: raw.userName,
      rating: raw.rating ?? raw.star ?? raw.score ?? 5,
      content: raw.content || raw.text || raw.comment,
      title: raw.title,
      images: raw.images,
      createdAt: raw.createdAt || raw.time || raw.date || new Date().toISOString(),
      likes: raw.likes,
      replies: raw.replies,
      orderInfo: raw.orderInfo,
      metadata: raw
    };
  }

  batchNormalize(rawList: any[]): RawReview[] {
    return rawList.map(r => this.normalize(r));
  }
}

export class PlatformAdapterFactory {
  private adapters: Map<Platform, PlatformAdapter> = new Map();

  constructor() {
    this.register(new TaobaoAdapter());
    this.register(new JDAdapter());
    this.register(new PDDAdapter());
    this.register(new DouyinAdapter());
  }

  register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.platform, adapter);
  }

  get(platform: Platform): PlatformAdapter {
    const adapter = this.adapters.get(platform);
    if (adapter) return adapter;
    const generic = new GenericAdapter(platform);
    this.register(generic);
    return generic;
  }
}

export const adapterFactory = new PlatformAdapterFactory();
