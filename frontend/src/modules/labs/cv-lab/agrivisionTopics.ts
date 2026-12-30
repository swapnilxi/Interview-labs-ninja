import { TOPICS } from './topics';

export const AGRIVISION_TOPICS = TOPICS.filter((topic) => topic.id.startsWith('agri-'));
export const WORLDFORGE_TOPICS = TOPICS.filter((topic) => topic.category === 'Advanced Computer Vision & Spatial AI');
