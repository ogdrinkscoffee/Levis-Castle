export interface StudyChapter {
  readonly id: string;
  readonly title: string;
  readonly fen: string;
  readonly notes: string;
  readonly linkedGameId?: string;
  readonly createdAtIso: string;
}

export interface StudyCollection {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly chapters: StudyChapter[];
  readonly updatedAtIso: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createStudyCollection(
  title: string,
  description = ''
): StudyCollection {
  const cleanTitle = title.trim() || 'Untitled study';
  return {
    id: makeId('study'),
    title: cleanTitle,
    description: description.trim(),
    chapters: [],
    updatedAtIso: new Date().toISOString(),
  };
}

export function addStudyChapter(
  study: StudyCollection,
  chapter: { title: string; fen: string; notes?: string; linkedGameId?: string }
): StudyCollection {
  const entry: StudyChapter = {
    id: makeId('chap'),
    title: chapter.title.trim() || `Chapter ${study.chapters.length + 1}`,
    fen: chapter.fen.trim(),
    notes: (chapter.notes ?? '').trim(),
    linkedGameId: chapter.linkedGameId,
    createdAtIso: new Date().toISOString(),
  };
  return {
    ...study,
    chapters: [...study.chapters, entry],
    updatedAtIso: new Date().toISOString(),
  };
}

export function updateChapterNotes(
  study: StudyCollection,
  chapterId: string,
  notes: string
): StudyCollection {
  return {
    ...study,
    chapters: study.chapters.map((c) =>
      c.id === chapterId ? { ...c, notes } : c
    ),
    updatedAtIso: new Date().toISOString(),
  };
}

export function deleteStudyChapter(
  study: StudyCollection,
  chapterId: string
): StudyCollection {
  return {
    ...study,
    chapters: study.chapters.filter((c) => c.id !== chapterId),
    updatedAtIso: new Date().toISOString(),
  };
}

export function exportStudyToPgn(study: StudyCollection): string {
  return study.chapters
    .map((chap, idx) => {
      const cleanNotes = chap.notes.replace(/[{}]/g, ' ').trim();
      return [
        `[Event "${study.title.replace(/"/g, '\\"')} — ${chap.title.replace(/"/g, '\\"')}"]`,
        '[Site "Local"]',
        `[Round "${idx + 1}"]`,
        '[SetUp "1"]',
        `[FEN "${chap.fen}"]`,
        '[Result "*"]',
        '',
        cleanNotes ? `{${cleanNotes}} *` : '*',
      ].join('\n');
    })
    .join('\n\n');
}
