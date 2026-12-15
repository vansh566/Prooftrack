require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const User = require('./models/User');
const Item = require('./models/Item');
const auth = require('./middleware/auth');
const upload = require('./middleware/upload');

const app = express();

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadsDir));
app.use(express.static(path.join(__dirname, 'public')));

// Health check route for Render
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'ProofTrack API' });
});

// ==================== AUTH ROUTES ====================

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: 'Email already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword });
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==================== ITEM ROUTES ====================

app.get('/api/items', auth, async (req, res) => {
  try {
    const { search, status } = req.query;
    const query = { user: req.userId };

    if (status && status !== 'All') query.status = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { serialNumber: { $regex: search, $options: 'i' } }
      ];
    }

    const items = await Item.find(query).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

const itemUpload = upload.fields([
  { name: 'receipt', maxCount: 1 },
  { name: 'photo', maxCount: 1 }
]);

app.post('/api/items', auth, itemUpload, async (req, res) => {
  try {
    const { name, category, serialNumber, purchaseDate, price, warrantyMonths } = req.body;

    const duplicate = await Item.findOne({ user: req.userId, serialNumber });
    if (duplicate) {
      return res.status(400).json({ message: 'Duplicate serial number already exists in your records.' });
    }

    const receiptPath = req.files?.receipt ? `/uploads/${req.files.receipt[0].filename}` : '';
    const photoPath = req.files?.photo ? `/uploads/${req.files.photo[0].filename}` : '';

    const history = [{ action: 'Item Created', details: `Added ${name} (SN: ${serialNumber})` }];
    if (receiptPath) history.push({ action: 'Receipt Uploaded', details: 'Purchase receipt attached' });
    if (photoPath) history.push({ action: 'Photo Uploaded', details: 'Item photo attached' });

    const item = await Item.create({
      user: req.userId,
      name,
      category,
      serialNumber,
      purchaseDate,
      price: Number(price),
      warrantyMonths: Number(warrantyMonths) || 12,
      receiptPath,
      photoPath,
      history
    });

    res.status(201).json(item);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.patch('/api/items/:id/status', auth, async (req, res) => {
  try {
    const { status } = req.body;
    const item = await Item.findOne({ _id: req.params.id, user: req.userId });
    if (!item) return res.status(404).json({ message: 'Item not found.' });

    item.status = status;
    item.history.push({ action: `Status Changed to ${status}`, details: `Marked as ${status}` });
    await item.save();
    res.json(item);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/items/:id/service', auth, async (req, res) => {
  try {
    const { date, cost, description } = req.body;
    const item = await Item.findOne({ _id: req.params.id, user: req.userId });
    if (!item) return res.status(404).json({ message: 'Item not found.' });

    item.serviceHistory.push({ date, cost: Number(cost) || 0, description });
    item.history.push({ action: 'Service Logged', details: `${description} (₹${cost || 0})` });
    await item.save();
    res.json(item);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.delete('/api/items/:id', auth, async (req, res) => {
  try {
    const deleted = await Item.findOneAndDelete({ _id: req.params.id, user: req.userId });
    if (!deleted) return res.status(404).json({ message: 'Item not found.' });
    res.json({ message: 'Item deleted successfully.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Centralized JSON error handler (catches Multer & unexpected errors cleanly)
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 400).json({ message: err.message || 'Server error' });
});

const PORT = process.env.PORT || 5000;

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, () => console.log(`ProofTrack running on port ${PORT}`));
  })
  .catch(err => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
