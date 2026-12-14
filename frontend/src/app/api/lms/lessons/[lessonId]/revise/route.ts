import { handleReviseLesson, handleListLessonRevisions } from 'fe-apis/lms';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ lessonId: string }> }
) {
  const { lessonId } = await params;
  return handleReviseLesson(lessonId, req);
}

export async function GET(req: Request, { params }: { params: Promise<{lessonId:string}> }) {
  const {lessonId}=await params;
  return handleListLessonRevisions(lessonId,req);
}
