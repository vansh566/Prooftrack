const mongoose = require('mongoose');

const serviceRecordSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  cost: { type: Number, default: 0 },
  description: { type: String, required: true, trim: true }
});

const historyEntrySchema = new mongoose.Schema({
  action: { type: String, required: true },
  details: { type: String },
  timestamp: { type: Date, default: Date.now }
});

const itemSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  serialNumber: { type: String, required: true, trim: true },
  purchaseDate: { type: Date, required: true },
  price: { type: Number, required: true },
  warrantyMonths: { type: Number, default: 12 },
  status: { type: String, enum: ['Owned', 'Lost', 'Recovered'], default: 'Owned' },
  receiptPath: { type: String, default: '' },
  photoPath: { type: String, default: '' },
  serviceHistory: [serviceRecordSchema],
  history: [historyEntrySchema]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Prevent duplicate serial numbers for the same user
itemSchema.index({ user: 1, serialNumber: 1 }, { unique: true });

// Virtual: Warranty End Date & Status
itemSchema.virtual('warrantyInfo').get(function () {
  const endDate = new Date(this.purchaseDate);
  endDate.setMonth(endDate.getMonth() + (this.warrantyMonths || 0));

  const today = new Date();
  const diffTime = endDate - today;
  const remainingDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  let status = 'Active';
  if (remainingDays <= 0) status = 'Expired';
  else if (remainingDays <= 30) status = 'Expiring Soon';

  return {
    endDate: endDate.toISOString().split('T')[0],
    remainingDays: remainingDays > 0 ? remainingDays : 0,
    status
  };
});

module.exports = mongoose.model('Item', itemSchema);