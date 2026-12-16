import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './config.js';

const REPORT_PATH = path.join(PATHS.data, 'ai-eval-report.json');

export function getAiEvalReport() {
  try {
    if (!fs.existsSync(REPORT_PATH)) return null;
    const report = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
    if (!report || typeof report !== 'object' || !Array.isArray(report.results)) return null;
    return report;
  } catch (error) {
    console.error('[ai-eval-report] 读取失败', error);
    return null;
  }
}
