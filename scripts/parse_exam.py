"""
DOCX → Exam JSON parser V2.

Key insight from user feedback: Đáp án đúng được mark bằng MÀU ĐỎ (FF0000),
không phải bold (như assumption ban đầu).

Strategy:
1. Trong phần ĐÁP ÁN, tìm runs có color = FF0000 chứa chữ A/B/C/D
2. Map qnum → first red letter found in that question's paragraph
3. Section ordering có thể shuffle nhưng question numbers vẫn sequential
"""

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

try:
    from docx import Document
    from docx.text.paragraph import Paragraph
except ImportError:
    print("ERROR: python-docx not installed")
    sys.exit(1)


# ============================================================
# DATA MODELS
# ============================================================
@dataclass
class Option:
    letter: str
    text: str


@dataclass
class Question:
    number: int
    text: str = ""
    options: list[Option] = field(default_factory=list)
    correctAnswer: Optional[str] = None
    confidence: float = 0.0  # 0-1, confidence in correctAnswer


@dataclass
class Section:
    title: str
    context: str = ""
    questionRange: list[int] = field(default_factory=list)


@dataclass
class Exam:
    title: str = ""
    subject: str = ""
    grade: str = ""
    examCode: str = ""
    instructions: str = ""
    totalQuestions: int = 0
    sections: list[Section] = field(default_factory=list)
    questions: list[Question] = field(default_factory=list)


# ============================================================
# REGEX
# ============================================================
QUESTION_START_RE = re.compile(r'^\*?\*?Question\s*(\d+)\s*[.\:]', re.IGNORECASE)
QUESTION_ANYWHERE_RE = re.compile(r'\*?\*?Question\s*(\d+)\s*[.\:]\s*\*?\*?', re.IGNORECASE)
OPTION_MARKER_RE = re.compile(r'\*?\*?([A-D])\*?\*?\s*[.\:]\s*\*?\*?')

# Color constants
RED_COLORS = {'FF0000', 'C00000', 'FF0000FF'}  # variants of red


# ============================================================
# COLOR DETECTION
# ============================================================
def is_red(run) -> bool:
    """Check if a run's text color is red (any common red variant)."""
    try:
        if run.font.color and run.font.color.rgb:
            color_str = str(run.font.color.rgb).upper()
            if color_str in RED_COLORS:
                return True
            # Also check if dominant red component
            if len(color_str) == 6:
                r = int(color_str[0:2], 16)
                g = int(color_str[2:4], 16)
                b = int(color_str[4:6], 16)
                # Strong red: R > 200, G+B < 100
                if r > 200 and g < 100 and b < 100:
                    return True
    except Exception:
        pass
    return False


def extract_red_letters_from_paragraph(p: Paragraph) -> list[tuple[str, int]]:
    """
    Find ALL runs có color đỏ, extract chữ A/B/C/D từ text.
    Returns list of (letter, position_index_in_text)
    
    Pattern matched (in red runs):
    - "A", "B", "C", "D" alone
    - "A.", "B.", "C.", "D." with dot
    - " A. ", " B. " etc với whitespace
    """
    results = []
    pos = 0  # cumulative character position
    
    for r in p.runs:
        run_text = r.text
        run_len = len(run_text)
        
        if not run_text.strip():
            pos += run_len
            continue
        
        if is_red(r):
            # Find any A/B/C/D in this red run
            # Use regex to find letter that's either alone, or followed by .
            matches = re.findall(r'\b([A-D])(?:\s*\.)?', run_text)
            for letter in matches:
                results.append((letter, pos))
                break  # only take first match per run to avoid noise
        
        pos += run_len
    
    return results


# ============================================================
# HELPERS
# ============================================================
def normalize_text(s: str) -> str:
    s = re.sub(r'\*\*+', '', s)
    s = re.sub(r'\s+', ' ', s)
    return s.strip()


def normalize_keep_newlines(s: str) -> str:
    """Like normalize_text but preserves \n. Collapse only horizontal whitespace."""
    # Split by newlines, normalize each line, rejoin
    lines = s.split('\n')
    lines = [re.sub(r'[ \t]+', ' ', l).strip() for l in lines]
    # Remove leading/trailing empty lines but keep middle ones
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    return '\n'.join(lines)

def paragraph_to_markdown(p) -> str:
    """
    Convert paragraph runs → markdown string.
    - Bold runs → **text**
    - Non-bold → text
    - Trim each run, normalize whitespace within run
    """
    parts = []
    for r in p.runs:
        if not r.text:
            continue
        text = r.text
        # Don't trim — keep spaces between bold/non-bold
        if r.bold and text.strip():
            # Bold: wrap in **
            stripped = text.strip()
            leading = text[:len(text) - len(text.lstrip())]
            trailing = text[len(text.rstrip()):]
            parts.append(f"{leading}**{stripped}**{trailing}")
        else:
            parts.append(text)
    result = ''.join(parts).strip()
    # Cleanup: merge consecutive bold markers, remove standalone bold punctuation
    result = re.sub(r'\*\*([^*]+)\*\*\s*\*\*([^*]+)\*\*', r'**\1\2**', result)
    result = re.sub(r'\*\*([\.\,\:\;\?\!])\*\*', r'\1', result)  # **.** → .
    return result


def split_options_from_text(text: str) -> tuple[str, list[Option]]:
    """Extract options A/B/C/D from text containing stem + options inline."""
    # Strip markdown bold markers before detecting option boundaries
    # (vì regex \b A \b không match qua **A.**)
    clean = re.sub(r'\*\*', '', text)
    
    positions = {}
    idx = 0
    for L in ['A', 'B', 'C', 'D']:
        m = re.search(rf'\b{L}\s*[.\:]', clean[idx:])
        if m:
            positions[L] = (idx + m.start(), idx + m.end())
            idx = idx + m.end()
        else:
            return (normalize_keep_newlines(text), [])
    
    # Use `clean` for content extraction (no bold markers)
    text = clean
    
    keys = ['A', 'B', 'C', 'D']
    options = []
    for i, k in enumerate(keys):
        start = positions[k][1]
        end = positions[keys[i + 1]][0] if i + 1 < len(keys) else len(text)
        opt_text = normalize_text(text[start:end])
        options.append(Option(letter=k, text=opt_text))
    
    stem = normalize_keep_newlines(text[:positions['A'][0]])
    return (stem, options)


# ============================================================
# MAIN PARSER
# ============================================================
def parse_exam(docx_path: str) -> Exam:
    doc = Document(docx_path)
    exam = Exam()

    # --- Metadata ---
    if doc.tables:
        for row in doc.tables[0].rows:
            for cell in row.cells:
                text = cell.text.strip()
                if 'ĐỀ KIỂM TRA' in text:
                    for line in [l.strip() for l in text.split('\n') if l.strip()]:
                        if 'ĐỀ KIỂM TRA' in line and 'NĂM HỌC' not in line:
                            exam.title = line
                        elif 'MÔN' in line.upper():
                            m = re.search(r'M[ÔO]N\s*[.\:]\s*(.+?)$', line)
                            if m:
                                full = m.group(1).strip()
                                g = re.search(r'(.+?)\s+(\d+)\s*$', full)
                                if g:
                                    exam.subject = g.group(1).strip()
                                    exam.grade = f"Lớp {g.group(2)}"
                                else:
                                    exam.subject = full
        if len(doc.tables) > 1:
            for cell in doc.tables[1].rows[0].cells:
                m = re.search(r'Mã đề\s*(\d+)', cell.text.strip())
                if m:
                    exam.examCode = m.group(1)

    # --- Find ĐÁP ÁN boundary ---
    answer_idx = None
    for i, p in enumerate(doc.paragraphs):
        if 'ĐÁP ÁN' in p.text:
            answer_idx = i
            break
    if answer_idx is None:
        raise ValueError("Không tìm thấy 'ĐÁP ÁN' boundary")

    exam_paras = doc.paragraphs[:answer_idx]
    answer_paras = doc.paragraphs[answer_idx:]

    # --- Parse exam section ---
    questions: dict[int, Question] = {}
    sections: list[Section] = []
    current_section: Optional[Section] = None
    pending_context: list[str] = []
    current_qnum: Optional[int] = None
    current_text_parts: list[str] = []

    def finalize():
        nonlocal current_qnum, current_text_parts
        if current_qnum is None:
            return
        full_text = '\n'.join(current_text_parts).strip()
        stem, options = split_options_from_text(full_text)
        questions[current_qnum] = Question(
            number=current_qnum, text=stem, options=options
        )
        current_qnum = None
        current_text_parts = []

    def update_section_range(qnum):
        nonlocal pending_context
        if current_section:
            if not current_section.questionRange:
                current_section.questionRange = [qnum, qnum]
                if pending_context:
                    current_section.context = '\n\n'.join(pending_context)
                    pending_context = []
            else:
                current_section.questionRange[1] = qnum

    SECTION_KEYWORDS = [
        'Choose the best', 'Read the following', 'Mark the letter',
        'Indicate the option', 'Choose the option',
    ]

    def is_section_header(p, text):
        """
        Detect section header. Strategy:
        1. Match section keyword (vd "Read the following", "Mark the letter")
        2. Must come at start of paragraph (not mid-sentence)
        Note: KHÔNG require bold vì admin có thể quên format đậm
        """
        text_lower = text.lower()
        for kw in SECTION_KEYWORDS:
            kw_lower = kw.lower()
            if text_lower.startswith(kw_lower) or text_lower[:5] + kw_lower in text_lower[:50]:
                return True
        return False

    for p in exam_paras:
        text = p.text.strip()
        if not text:
            continue

        all_q_matches = list(QUESTION_ANYWHERE_RE.finditer(text))

        if all_q_matches:
            if len(all_q_matches) > 1:
                finalize()
                for i_m, m in enumerate(all_q_matches):
                    qnum = int(m.group(1))
                    start = m.end()
                    end = all_q_matches[i_m + 1].start() if i_m + 1 < len(all_q_matches) else len(text)
                    qtext = text[start:end].strip()
                    current_qnum = qnum
                    current_text_parts = [qtext]
                    finalize()
                    update_section_range(qnum)
            else:
                finalize()
                m = all_q_matches[0]
                qnum = int(m.group(1))
                rest = text[m.end():].strip()
                current_qnum = qnum
                current_text_parts = [rest] if rest else []
                update_section_range(qnum)
        elif is_section_header(p, text):
            finalize()
            if current_section and current_section.questionRange:
                sections.append(current_section)
            current_section = Section(title=normalize_text(text), context="")
            pending_context = []
        else:
            if current_qnum is not None:
                current_text_parts.append(paragraph_to_markdown(p) or text)
            elif current_section and not current_section.questionRange:
                # Convert paragraph với formatting → markdown
                md = paragraph_to_markdown(p)
                if md:
                    pending_context.append(md)

    finalize()
    if current_section and current_section.questionRange:
        sections.append(current_section)

    # ============================================================
    # ANSWER KEY PARSING (V2: dùng COLOR ĐỎ)
    # ============================================================
    correct_answers: dict[int, str] = {}
    current_q_in_answers: Optional[int] = None
    pending_red_letter: Optional[str] = None  # letter detected but no Q context yet

    for p in answer_paras:
        text = p.text.strip()
        if not text:
            continue

        q_matches = list(QUESTION_ANYWHERE_RE.finditer(text))
        red_letters = extract_red_letters_from_paragraph(p)

        if q_matches:
            # Has 1+ question markers
            if len(q_matches) > 1:
                # Multiple Qs trong same paragraph
                # Match positions để pair với red letters
                # For each Q match, find red letters that come AFTER its position
                for i_m, m in enumerate(q_matches):
                    qnum = int(m.group(1))
                    q_start = m.end()
                    q_end = q_matches[i_m + 1].start() if i_m + 1 < len(q_matches) else len(text)
                    # Find red letter trong range [q_start, q_end]
                    for letter, pos in red_letters:
                        if q_start <= pos < q_end:
                            correct_answers[qnum] = letter
                            break
                    current_q_in_answers = qnum
            else:
                # Single Q
                qnum = int(q_matches[0].group(1))
                current_q_in_answers = qnum
                if red_letters:
                    # Take first red letter in this paragraph
                    correct_answers[qnum] = red_letters[0][0]
                elif pending_red_letter:
                    # Red letter from previous paragraph
                    correct_answers[qnum] = pending_red_letter
                    pending_red_letter = None
        else:
            # No Q marker - might be continuation
            if current_q_in_answers is not None and red_letters:
                if current_q_in_answers not in correct_answers:
                    correct_answers[current_q_in_answers] = red_letters[0][0]
            elif red_letters and current_q_in_answers is None:
                # Save for next Q paragraph
                pending_red_letter = red_letters[0][0]

    # Apply answers với confidence
    for qnum, q in questions.items():
        if qnum in correct_answers:
            answer = correct_answers[qnum]
            # Validate: answer phải trong A-D
            if answer in ['A', 'B', 'C', 'D']:
                q.correctAnswer = answer
                q.confidence = 1.0  # color-based detection rất reliable

    # Sort
    exam.questions = [questions[k] for k in sorted(questions.keys())]
    exam.sections = sections
    exam.totalQuestions = len(exam.questions)

    if not exam.title:
        exam.title = f"Đề kiểm tra {exam.subject} {exam.grade}".strip()

    return exam


# ============================================================
# OUTPUT
# ============================================================
def exam_to_dict(exam: Exam) -> dict:
    return {
        "title": exam.title,
        "subject": exam.subject,
        "grade": exam.grade,
        "examCode": exam.examCode,
        "instructions": exam.instructions,
        "totalQuestions": exam.totalQuestions,
        "sections": [
            {"title": s.title, "context": s.context, "questionRange": s.questionRange}
            for s in exam.sections
        ],
        "questions": [
            {
                "number": q.number,
                "text": q.text,
                "options": [{"letter": o.letter, "text": o.text} for o in q.options],
                "correctAnswer": q.correctAnswer,
                "confidence": q.confidence,
            }
            for q in exam.questions
        ],
    }


def validate_exam(exam: Exam) -> list[str]:
    issues = []
    if not exam.questions:
        return ["ERROR: No questions found"]
    
    qnums = [q.number for q in exam.questions]
    expected = list(range(1, max(qnums) + 1))
    missing = [n for n in expected if n not in qnums]
    if missing:
        issues.append(f"WARNING: Missing Q numbers: {missing}")
    
    for q in exam.questions:
        if not q.text:
            issues.append(f"INFO: Q{q.number} no stem (fill-in-blank in passage)")
        if len(q.options) != 4:
            issues.append(f"ERROR: Q{q.number} has {len(q.options)} options")
        if not q.correctAnswer:
            issues.append(f"WARNING: Q{q.number} no answer marked")
    
    return issues


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 parse_exam_v2.py <input.docx> [output.json]")
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2] if len(sys.argv) > 2 else input_path.replace('.docx', '.json')
    
    if not Path(input_path).exists():
        print(f"ERROR: File not found: {input_path}")
        sys.exit(1)
    
    print(f"📖 Parsing {input_path}...")
    exam = parse_exam(input_path)
    
    print(f"\n📋 Metadata:")
    print(f"  Title:    {exam.title}")
    print(f"  Subject:  {exam.subject}")
    print(f"  Grade:    {exam.grade}")
    print(f"  Mã đề:    {exam.examCode}")
    print(f"  Questions: {exam.totalQuestions}")
    print(f"  Sections: {len(exam.sections)}")
    
    answered = sum(1 for q in exam.questions if q.correctAnswer)
    print(f"  Answered: {answered}/{exam.totalQuestions} ({100*answered//exam.totalQuestions if exam.totalQuestions else 0}%)")
    
    issues = validate_exam(exam)
    errors = [i for i in issues if i.startswith('ERROR')]
    warnings = [i for i in issues if i.startswith('WARNING')]
    infos = [i for i in issues if i.startswith('INFO')]
    
    if errors:
        print(f"\n❌ Errors ({len(errors)}):")
        for i in errors:
            print(f"  - {i}")
    if warnings:
        print(f"\n⚠️  Warnings ({len(warnings)}):")
        for i in warnings:
            print(f"  - {i}")
    if infos:
        print(f"\nℹ️  Info ({len(infos)}):")
        for i in infos[:5]:
            print(f"  - {i}")
        if len(infos) > 5:
            print(f"  ... ({len(infos) - 5} more)")
    
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(exam_to_dict(exam), f, ensure_ascii=False, indent=2)
    print(f"\n💾 Saved: {output_path}")


if __name__ == '__main__':
    main()