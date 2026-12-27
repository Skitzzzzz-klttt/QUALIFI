export async function api(path, method = 'GET', body) {
  const multipart = body instanceof FormData;
  const response = await fetch('/api' + path, {
    method, credentials: 'include',
    headers: body && !multipart ? { 'Content-Type': 'application/json' } : {},
    body: multipart ? body : JSON.stringify(body)
  });
  if (response.status === 204) return;
  if (response.ok && response.headers.get('Content-Type') === 'application/pdf') return response.blob();
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed.');
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

// Practice-only bootstrap for the isolated lab. No real account or Atlas data.
export async function startPractice() {
  try {
    await api('/auth/me');
    return (await api('/jobs')).jobs;
  } catch (error) {
    if (error.status !== 401) throw error;
  }
  const user = { email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID() };
  await api('/auth/register', 'POST', { displayName: 'Maya Chen', ...user });
  await api('/auth/login', 'POST', user);
  const [{ jobs }, { skills }] = await Promise.all([api('/jobs'), api('/skills')]);
  const ids = new Map(skills.map(skill => [skill.name, skill._id]));
  await api('/profile', 'PATCH', { experienceMonths: 6 });
  for (const [name, level] of [['HTML', 2], ['CSS', 2], ['JavaScript', 1]]) {
    await api('/profile/skills', 'POST', { skillId: ids.get(name), level });
  }
  for (const title of ['Junior Frontend Developer', 'UI Engineer']) {
    const job = jobs.find(job => job.title === title);
    if (job) await api('/saved-jobs', 'POST', { jobId: job._id });
  }
  return jobs;
}

export function coursePath(target) {
  return target === 'saved' ? '/saved-jobs/recommendations' : '/jobs/' + target + '/recommendations';
}

export async function updateSkill(skill, value) {
  const { skillId } = skill;
  const path = '/profile/skills/' + skillId;
  if (value === 'missing') return api(path, 'DELETE');
  const level = value === 'unknown' ? null : Number(value);
  if (skill.status === 'missing') return api('/profile/skills', 'POST', { skillId, level });
  return api(path, 'PATCH', { level });
}
