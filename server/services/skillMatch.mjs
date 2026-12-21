// Profile and job skills use shared catalogue IDs. MongoDB can return separate
// ObjectId instances for the same skill, so compare their string values.
function skillKey(entry) {
  return String(entry.skillId);
}

function compareSkill(levels, requirement) {
  const id = skillKey(requirement);
  const minimumLevel = requirement.minimumLevel ?? null;
  const level = levels.get(id) ?? null;
  let status;
  if (!levels.has(id)) status = 'missing';
  else if (minimumLevel === null) status = 'met';
  else if (level === null) status = 'unconfirmed';
  else status = level >= minimumLevel ? 'met' : 'below';

  return {
    skillId: id, name: requirement.name ?? null, level, minimumLevel, status,
    levelGap: status === 'below' ? minimumLevel - level : null
  };
}

function compareExperience(profileMonths, minimumMonths) {
  if (minimumMonths == null) {
    return { profileMonths, minimumMonths: null, status: 'unspecified', gapMonths: null };
  }
  if (profileMonths == null && minimumMonths > 0) {
    return { profileMonths: null, minimumMonths, status: 'unconfirmed', gapMonths: null };
  }
  const gapMonths = Math.max(0, minimumMonths - (profileMonths ?? 0));
  return { profileMonths, minimumMonths, status: gapMonths ? 'below' : 'met', gapMonths };
}

// Read only the two current records. No stored score, profile edits or course credit.
export function matchSkills(profile, job) {
  const levels = new Map();
  for (const skill of profile.skills) {
    const key = skillKey(skill);
    if (levels.has(key)) throw new Error('Duplicate profile skill');
    levels.set(key, skill.level);
  }
  const required = [];
  const preferred = [];
  const seen = new Set();
  for (const requirement of job.requirements) {
    const key = skillKey(requirement);
    if (seen.has(key)) throw new Error('Duplicate job requirement');
    seen.add(key);
    const group = requirement.isMandatory ? required : preferred;
    group.push(compareSkill(levels, requirement));
  }

  // Unconfirmed levels remain in the denominator. Preferred skills never enter it.
  const met = required.filter(skill => skill.status === 'met').length;
  const total = required.length;
  const percent = total ? Math.round(100 * met / total) : null;
  return {
    coverage: { met, total, percent },
    required, preferred,
    experience: compareExperience(profile.experienceMonths ?? null, job.minimumExperienceMonths),
    formalRequirements: job.formalRequirements.map(({ kind, title, isMandatory }) => ({ kind, title, isMandatory }))
  };
}
