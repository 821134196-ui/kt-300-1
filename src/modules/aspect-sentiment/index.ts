export * from './dictionary';
export * from './sentimentModel';

import { AspectSentimentAnalyzer, aspectSentimentAnalyzer,
  sentimentModelRegistry } from './sentimentModel';
import { AspectDictionaryManager, aspectDictionaryManager } from './dictionary';

export const aspectAnalyzer = AspectDictionaryManager;

export { AspectSentimentAnalyzer, aspectSentimentAnalyzer, sentimentModelRegistry, aspectDictionaryManager, AspectDictionaryManager };
