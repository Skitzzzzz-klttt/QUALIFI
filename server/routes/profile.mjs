import { Router } from 'express';
import { readProfile, editProfile, addSkill, editSkill, removeSkill } from '../controllers/profile.mjs';

// Mounted at /api/profile after requireLogin has loaded the session owner's profile.
export const profileRoutes = Router();
profileRoutes.get('/', readProfile);
profileRoutes.patch('/', editProfile);
profileRoutes.post('/skills', addSkill);
profileRoutes.patch('/skills/:id', editSkill);
profileRoutes.delete('/skills/:id', removeSkill);
