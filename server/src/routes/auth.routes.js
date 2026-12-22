import { Router } from 'express';
import { loginUser, signupUser } from '../services/authService.js';
import { isPlainNonEmptyString, isValidEmail } from '../utils/validation.js';

const router = Router();

router.post('/signup', async (req, res, next) => {
  try {
    const { name, email, password } = req.body ?? {};

    if (!isPlainNonEmptyString(name, 1, 80)) {
      return res.status(400).json({ error: 'Name is required (1-80 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    }

    const result = await signupUser({ name: name.trim(), email: email.trim(), password });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};

    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }

    const result = await loginUser({ email: email.trim(), password });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
