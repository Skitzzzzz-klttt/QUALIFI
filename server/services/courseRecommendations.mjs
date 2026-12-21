// A gap belongs to a particular job. An undisclosed level first needs confirmation.
export function learningNeeds(matches) {
  const gaps = [];
  const unconfirmed = [];
  for (const { jobId, title, required, preferred } of matches) {
    for (const [priority, skills] of [['required', required], ['preferred', preferred]]) {
      for (const skill of skills) {
        const need = { ...skill, priority, jobId: String(jobId), jobTitle: title };
        if (skill.status === 'unconfirmed') unconfirmed.push(need);
        if (skill.status === 'below' || skill.status === 'missing') gaps.push(need);
      }
    }
  }
  return { gaps, unconfirmed };
}

// Count distinct roles first so multiple gaps in one role do not inflate its reach.
function compare(a, b) {
  return b.requiredJobs - a.requiredJobs || b.requiredGaps - a.requiredGaps
    || b.preferredJobs - a.preferredJobs || b.reasons.length - a.reasons.length
    || a.title.localeCompare(b.title, 'en') || a.courseId.localeCompare(b.courseId);
}

export function rankCourses(gaps, courses, progress = []) {
  const bySkill = new Map();
  for (const gap of gaps) {
    if (!bySkill.has(gap.skillId)) bySkill.set(gap.skillId, []);
    bySkill.get(gap.skillId).push(gap);
  }
  const history = new Map(progress.map(item => [String(item.courseId), item.status]));
  const covered = new Set();
  const recommendations = [];
  const completed = [];
  for (const course of courses) {
    if (!course.isActive) continue;
    const reasons = [];
    const required = new Set();
    const preferred = new Set();
    for (const { skillId, explanation } of course.coverage) {
      for (const gap of bySkill.get(String(skillId)) ?? []) {
        reasons.push({ ...gap, explanation });
        covered.add(gap.skillId);
        (gap.priority === 'required' ? required : preferred).add(gap.jobId);
      }
    }
    if (!reasons.length) continue;
    reasons.sort((a, b) => Number(b.priority === 'required') - Number(a.priority === 'required'));
    const courseId = String(course._id);
    const status = history.get(courseId) ?? null;
    const group = status === 'completed' ? completed : recommendations;
    group.push({
      courseId, title: course.title, provider: course.provider, resourceType: course.resourceType,
      url: course.url, lastCheckedAt: course.lastCheckedAt, status, reasons,
      requiredJobs: required.size, preferredJobs: preferred.size,
      requiredGaps: reasons.filter(r => r.priority === 'required').length
    });
  }
  return {
    recommendations: recommendations.sort(compare),
    completed: completed.sort(compare),
    uncovered: gaps.filter(gap => !covered.has(gap.skillId))
  };
}
