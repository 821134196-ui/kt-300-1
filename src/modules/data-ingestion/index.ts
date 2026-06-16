export * from './adapters';
export * from './cleaning';
export * from './importer';

import { DataImporter } from './importer';
import { CleanPipeline } from './cleaning';
import { adapterFactory } from './adapters';

export const defaultCleanPipeline = new CleanPipeline();
export const defaultDataImporter = new DataImporter(defaultCleanPipeline);
export { adapterFactory };
