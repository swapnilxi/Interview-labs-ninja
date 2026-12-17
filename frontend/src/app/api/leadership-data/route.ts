import {
  coachLeadershipResponse,
  listLeadershipRecords,
  saveLeadershipRecord,
} from 'fe-apis/leadershipLab';

export const maxDuration = 60;
export const GET = listLeadershipRecords;
export const PUT = saveLeadershipRecord;
export const POST = coachLeadershipResponse;
