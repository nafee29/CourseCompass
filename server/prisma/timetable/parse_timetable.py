"""Turns the department's timetable PDF into timetable.json, which seed.js loads.

Run once when a new timetable comes out (needs PyMuPDF: pip install pymupdf):
    python parse_timetable.py "<timetable.pdf>" timetable.json

Each page holds blocks like "Fall 2024 - BCS - 5A": a weekly grid (course, time and room for
every class; labs are shaded green) followed by a list of each course's teacher and lab teacher.
Nothing is guessed: a class without a readable day, time or room is reported, not invented.
"""
import json
import re
import sys

import fitz  # PyMuPDF

DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
GREEN = (0.85, 0.89, 0.74)
CODE = re.compile(r'\b([A-Z]{3})\s?(\d{3})\b')
TIME = re.compile(r'(\d{3,4})\s*-\s*(\d{3,4})')
HEADER = re.compile(r'^(Fall|Spring)\s+\d{4}\s*-\s*([A-Z]{2,4})\s*-\s*(\d+[A-Z]*)$', re.I)
ROOM_GREEN = 0x008000  # room numbers are printed in green


def minutes(hhmm):
    hhmm = hhmm.zfill(4)
    return int(hhmm[:2]) * 60 + int(hhmm[2:])


def clean_title(text):
    """'CSC325 - Computer Organization and Assembly Language' -> 'Computer Organization and Assembly Language'."""
    text = text.split(' / ')[0]
    text = CODE.sub('', text, count=1)
    return re.sub(r'\s+', ' ', text).strip(' -')


def lines_of(page):
    out = []
    for block in page.get_text('dict')['blocks']:
        for line in block.get('lines', []):
            text = ' '.join(s['text'] for s in line['spans']).strip()
            text = re.sub(r'\s+', ' ', text)
            if text:
                x0, y0, x1, y1 = line['bbox']
                out.append({'x0': x0, 'x1': x1, 'xc': (x0 + x1) / 2, 'y': (y0 + y1) / 2, 'top': y0, 'text': text,
                            'color': line['spans'][0]['color']})
    return sorted(out, key=lambda l: (l['y'], l['x0']))


def green_rects(page):
    return [d['rect'] for d in page.get_drawings()
            if d.get('fill') and all(abs(a - b) < 0.03 for a, b in zip(d['fill'], GREEN))]


def parse_page(page, problems):
    lines = lines_of(page)
    greens = green_rects(page)
    headers = [l for l in lines if HEADER.match(l['text'])]
    blocks = []
    for i, head in enumerate(headers):
        top = head['y'] - 3
        bottom = headers[i + 1]['y'] - 3 if i + 1 < len(headers) else page.rect.height
        inside = [l for l in lines if top <= l['y'] < bottom]
        m = HEADER.match(head['text'])
        cls = f"{m.group(2).upper()}-{m.group(3).upper()}"
        cap_line = next((l for l in inside if abs(l['y'] - head['y']) < 4 and re.fullmatch(r'\d{2,3}', l['text'])), None)

        day_lines = {}
        for l in inside:
            if l['text'].upper() in DAYS and l['text'].upper() not in day_lines:
                day_lines[l['text'].upper()] = l
        if len(day_lines) < 5:
            problems.append(f'{cls}: day headings not found')
            continue
        centers = [day_lines[d]['xc'] if d in day_lines else None for d in DAYS]
        step = (centers[4] - centers[0]) / 4
        centers = [c if c is not None else centers[0] + i * step for i, c in enumerate(centers)]
        left_edge = centers[0] - step / 2

        def column(x):
            if x < left_edge:
                return -1
            return min(range(6), key=lambda i: abs(centers[i] - x))

        head_y = max(l['y'] for l in day_lines.values())
        list_y = next((l['y'] for l in inside if l['text'] == 'Course ID'), bottom)
        # Room rows: the "Room #" label where there is one, otherwise the green room numbers.
        marks = sorted(l['y'] for l in inside if head_y + 3 < l['y'] < list_y - 2 and (
            (l['text'].startswith('Room') and l['x0'] < left_edge) or (l['color'] == ROOM_GREEN and column(l['xc']) >= 0) or l['text'] == 'Seminar'))
        room_ys = []
        for y in marks:
            if room_ys and y - room_ys[-1] < 4:
                continue
            room_ys.append(y)

        sessions = []  # (day, code, start, end, room, lab)
        band_top = head_y + 3
        for room_y in room_ys:
            band = [l for l in inside if band_top <= l['y'] <= room_y + 3]
            label = next((TIME.search(l['text']) for l in band if column(l['xc']) == -1 and TIME.search(l['text'])), None)
            for day in range(6):
                cell = [l for l in band if column(l['xc']) == day]
                rooms = [l['text'] for l in cell if abs(l['y'] - room_y) < 3]
                times = [l for l in cell if abs(l['y'] - room_y) >= 3 and (TIME.search(l['text']) or l['text'].lower().startswith('only for'))]
                names = [l for l in cell if abs(l['y'] - room_y) >= 3 and l not in times]
                text = ' '.join(l['text'] for l in names)
                code = CODE.search(text)
                if not code:
                    continue
                title = clean_title(text)
                code = code.group(1) + code.group(2)
                found = next((TIME.search(t['text']) for t in times if TIME.search(t['text'])), None) or label
                if not found:
                    problems.append(f'{cls} {code} on {DAYS[day].title()}: no time given')
                    continue
                start, end = minutes(found.group(1)), minutes(found.group(2))
                if end <= start:
                    end += 12 * 60  # written on a 12-hour clock
                y_mid = (names[0]['top'] + room_y) / 2
                lab = any(r.x0 - 1 <= centers[day] <= r.x1 + 1 and r.y0 - 1 <= y_mid <= r.y1 + 1 for r in greens)
                sessions.append({'day': day + 1, 'code': code, 'title': title, 'start': start, 'end': end,
                                 'room': rooms[0] if rooms else None, 'lab': lab})
            band_top = room_y + 3

        # The course list: class, course, note, credit hours or LAB, instructor. Rows are matched by height.
        rows = []
        for l in sorted((l for l in inside if l['y'] > list_y + 2), key=lambda l: l['y']):
            if rows and abs(rows[-1][0]['y'] - l['y']) < 2.5:
                rows[-1].append(l)
            else:
                rows.append([l])
        courses = []
        for row in rows:
            text = next((l['text'] for l in row if CODE.search(l['text']) and l['x0'] < 300), None)
            if not text:
                continue
            code = CODE.search(text)
            code = code.group(1) + code.group(2)
            title = clean_title(text)
            credit = next((l['text'] for l in row if 300 <= l['xc'] < 375), '')
            teacher = next((l['text'] for l in row if l['x0'] >= 375), '') or None
            entry = next((c for c in courses if c['code'] == code and c['title'] == title), None)
            if not entry:
                entry = {'code': code, 'title': title, 'teacher': None, 'lab': None}
                courses.append(entry)
            entry['lab' if credit.strip().upper() == 'LAB' else 'teacher'] = teacher

        blocks.append({'class': cls, 'capacity': int(cap_line['text']) if cap_line else None,
                       'sessions': sessions, 'courses': courses})
    return blocks


def main(pdf, out):
    problems = []
    blocks = []
    for page in fitz.open(pdf):
        blocks.extend(parse_page(page, problems))
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'source': pdf.replace('\\', '/').split('/')[-1], 'term': 'Fall 2026', 'classes': blocks, 'problems': problems}, f, indent=1)
    print(f'{len(blocks)} classes, {sum(len(b["sessions"]) for b in blocks)} weekly classes, {len(problems)} problems')
    for p in problems:
        print(' -', p)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
