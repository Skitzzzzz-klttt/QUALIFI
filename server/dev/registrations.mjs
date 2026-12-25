import { pagination } from '../controllers/pagination.mjs';
import { directoryName } from './directory-view.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const allowed = new Set(['q', 'period', 'sort', 'page', 'limit']);

export async function registrations(profiles, query) {
  const { q='', period='all', sort='newest' } = query;
  const paging = pagination(query);
  if (paging.error || Object.keys(query).some(key => !allowed.has(key)) ||
      typeof q !== 'string' || q.length > 254 || !['all','day','week'].includes(period) ||
      !['newest','oldest'].includes(sort)) {
    return null;
  }

  const now = Date.now();
  const since = { day:new Date(now - dayMs), week:new Date(now - 7 * dayMs) };
  const filter = {};
  if (period !== 'all') filter.createdAt = { $gte:since[period] };
  if (q.trim()) {
    const pattern = new RegExp(RegExp.escape(q.trim()), 'i');
    filter.$or = [{ displayName:pattern }, { email:pattern }];
  }
  const direction = sort === 'oldest' ? 1 : -1;
  // One snapshot for global counts and filtered rows. Inclusion-only projections
  // keep hashes, login identifiers and applicant details out of the directory.
  // The view already filters local registrations and removes the identifier.
  const directory = profiles.collectionName === directoryName;
  const [result] = await profiles.aggregate([
    ...(directory ? [] : [{ $match:{ authProvider:'local' } }]),
    { $project:{ _id:0, displayName:1, email:1, createdAt:1 } },
    { $facet:{
      counts:[{ $group:{
        _id:null, total:{ $sum:1 },
        week:{ $sum:{ $cond:[{ $gte:['$createdAt',since.week] },1,0] } },
        day:{ $sum:{ $cond:[{ $gte:['$createdAt',since.day] },1,0] } }
      } }, { $project:{ _id:0 } }],
      matched:[{ $match:filter }, { $count:'count' }],
      accounts:[
        { $match:filter }, { $sort:{ createdAt:direction, email:direction } },
        { $skip:paging.skip }, { $limit:paging.limit }
      ]
    } }
  ], { maxTimeMS: 5000 }).toArray();
  return { counts:result.counts[0] ?? { total:0, week:0, day:0 },
    matched:result.matched[0]?.count ?? 0, accounts:result.accounts };
}
