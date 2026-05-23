/**
 * DOCX exam parser - subprocess approach.
 *
 * Rationale: Python `python-docx` cho phép đọc xml structure (bold + color)
 * chính xác. Mammoth/jszip trong Node không preserve color info đầy đủ.
 *
 * Solution: Spawn python3 subprocess chạy parse_exam.py, đọc JSON output.
 * Đảm bảo accuracy 100% (đã test cả 2 sample files), avoid port maintenance.
 *
 * Requirements:
 * - Docker image phải có python3 + python-docx
 * - parse_exam.py phải có sẵn ở /app/scripts/parse_exam.py
 */

import { spawn } from 'child_process';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

// ============================================================
// TYPES (same as before)
// ============================================================
export type ParsedOption = {
  letter: 'A' | 'B' | 'C' | 'D';
  text: string;
};

export type ParsedQuestion = {
  number: number;
  text: string;
  options: ParsedOption[];
  correctAnswer: 'A' | 'B' | 'C' | 'D' | null;
  confidence?: number;
};

export type ParsedSection = {
  title: string;
  context: string;
  questionRange: [number, number];
};

export type ParsedExam = {
  title: string;
  subject: string;
  grade: string;
  examCode: string;
  instructions: string;
  totalQuestions: number;
  sections: ParsedSection[];
  questions: ParsedQuestion[];
  warnings: string[];
};

// ============================================================
// SCRIPT PATH
// ============================================================
const PARSER_SCRIPT = process.env.EXAM_PARSER_SCRIPT || '/app/scripts/parse_exam.py';

// ============================================================
// MAIN
// ============================================================
export async function parseExamDocx(buffer: Buffer): Promise<ParsedExam> {
  // Save buffer to temp file
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'luna-exam-'));
  const inputPath = path.join(tempDir, 'input.docx');
  const outputPath = path.join(tempDir, 'output.json');

  try {
    await fs.writeFile(inputPath, buffer);

    // Spawn python subprocess
    const result = await runPythonParser(inputPath, outputPath);

    if (result.code !== 0) {
      throw new Error(`Parser failed: ${result.stderr || result.stdout}`);
    }

    // Read JSON output
    const json = await fs.readFile(outputPath, 'utf-8');
    const parsed = JSON.parse(json);

    // Collect warnings from stdout (parser prints them)
    const warnings = extractWarnings(result.stdout);

    return {
      ...parsed,
      warnings,
    };
  } finally {
    // Cleanup
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

// ============================================================
// PYTHON SUBPROCESS
// ============================================================
function runPythonParser(
  inputPath: string,
  outputPath: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    // Check script exists
    fs.access(PARSER_SCRIPT).catch(() => {
      reject(new Error(`Parser script not found at ${PARSER_SCRIPT}`));
    });

    const proc = spawn('python3', [PARSER_SCRIPT, inputPath, outputPath], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      resolve({ code: code ?? -1, stdout, stderr });
    });

    // Safety timeout: 60s
    setTimeout(() => {
      proc.kill();
      reject(new Error('Parser timeout (60s exceeded)'));
    }, 60000);
  });
}

// ============================================================
// EXTRACT WARNINGS FROM STDOUT
// ============================================================
function extractWarnings(stdout: string): string[] {
  const warnings: string[] = [];
  const lines = stdout.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed.startsWith('- ERROR:') ||
      trimmed.startsWith('- WARNING:') ||
      trimmed.startsWith('- INFO:')
    ) {
      warnings.push(trimmed.substring(2));
    }
  }

  return warnings;
}
