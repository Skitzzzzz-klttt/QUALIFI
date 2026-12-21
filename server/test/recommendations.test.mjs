import test from 'node:test';
import assert from 'node:assert/strict';
import { learningNeeds, rankCourses } from '../services/courseRecommendations.mjs';

const gap = (skillId, jobId, priority = 'required') => ({ skillId, jobId, priority, status: 'missing' });
const course = (title, ...ids) => ({
  _id: title, title, isActive: true,
  coverage: ids.map(skillId => ({ skillId, explanation: 'Practice ' + skillId }))
});

test('only missing and below-minimum skills generate training needs', () => {
  const { gaps, unconfirmed } = learningNeeds([{ jobId: 'a', title: 'Role',
    required: [{ status: 'unconfirmed' }, { status: 'met' }, { status: 'below' }],
    preferred: [{ status: 'missing' }, { status: 'met' }] }]);
  assert.deepEqual(gaps.map(g => g.priority), ['required', 'preferred']);
  assert.equal(unconfirmed.length, 1);
});

test('orders by required job reach before gap count, then preferred coverage and stable title', () => {
  const gaps = [gap('js','1'), gap('js','2'), gap('css','1'), gap('html','1'), gap('git','3','preferred')];
  const courses = [course('Git','git'), course('Layout','html','css'), course('Z','js'), course('A','js')];
  const { recommendations } = rankCourses(gaps, courses);
  assert.deepEqual(recommendations.map(r => r.title), ['A','Z','Layout','Git']);
  assert.equal(recommendations[0].requiredJobs, 2);
  assert.equal(recommendations[2].requiredJobs, 1);
  assert.equal(recommendations[2].reasons.length, 2);
});

test('one resource per course, explanations only for gaps, no fallback to inactive material', () => {
  const courses = [course('Layout','html','css','git'), { ...course('Inactive','ts'), isActive: false }];
  const result = rankCourses([gap('html','1'), gap('ts','1'), gap('css','2','preferred')], courses);
  assert.equal(result.recommendations.length, 1);
  assert.deepEqual(result.recommendations[0].reasons.map(r => r.explanation), ['Practice html','Practice css']);
  assert.equal(result.uncovered[0].skillId, 'ts');
  assert.deepEqual(rankCourses([], courses).recommendations, []);
});
