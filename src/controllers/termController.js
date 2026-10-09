import Term from '../models/Term.js';
import CommercialInvoice from '../models/CommercialInvoice.js';

const validateTerm = (termLabel, termDays) => {
  const label = typeof termLabel === 'string' ? termLabel.trim() : '';
  const days = Number(termDays);
  if (!label) return { message: 'Term label is required' };
  if (!Number.isInteger(days) || days < 1) return { message: 'Term days must be a positive whole number' };
  return { label, days };
};

export const getAllTerms = async (req, res) => {
  try {
    const includeInactive = req.user?.role === 'Admin' && req.query.includeInactive === 'true';
    const query = includeInactive ? {} : { isActive: true };
    const terms = await Term.find(query).sort({ termDays: 1, termLabel: 1 });
    res.json({ success: true, data: { terms } });
  } catch (error) {
    console.error('Get terms error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve terms' });
  }
};

export const createTerm = async (req, res) => {
  try {
    const validation = validateTerm(req.body.termLabel, req.body.termDays);
    if (validation.message) return res.status(400).json({ success: false, message: validation.message });

    const duplicate = await Term.findOne({
      $or: [
        { termDays: validation.days },
        { termLabel: validation.label }
      ]
    });
    if (duplicate) return res.status(400).json({ success: false, message: 'A term with this label or number of days already exists' });

    const term = await Term.create({
      termLabel: validation.label,
      termDays: validation.days,
      createdBy: req.user._id
    });
    res.status(201).json({ success: true, message: 'Term created successfully', data: { term } });
  } catch (error) {
    console.error('Create term error:', error);
    res.status(500).json({ success: false, message: 'Failed to create term' });
  }
};

export const updateTerm = async (req, res) => {
  try {
    const validation = validateTerm(req.body.termLabel, req.body.termDays);
    if (validation.message) return res.status(400).json({ success: false, message: validation.message });

    const term = await Term.findById(req.params.id);
    if (!term) return res.status(404).json({ success: false, message: 'Term not found' });

    const duplicate = await Term.findOne({
      _id: { $ne: req.params.id },
      $or: [
        { termDays: validation.days },
        { termLabel: validation.label }
      ]
    });
    if (duplicate) return res.status(400).json({ success: false, message: 'A term with this label or number of days already exists' });

    term.termLabel = validation.label;
    term.termDays = validation.days;
    term.updatedBy = req.user._id;
    await term.save();
    res.json({ success: true, message: 'Term updated successfully', data: { term } });
  } catch (error) {
    console.error('Update term error:', error);
    res.status(500).json({ success: false, message: 'Failed to update term' });
  }
};

export const toggleTermStatus = async (req, res) => {
  try {
    const term = await Term.findById(req.params.id);
    if (!term) return res.status(404).json({ success: false, message: 'Term not found' });
    term.isActive = !term.isActive;
    term.updatedBy = req.user._id;
    await term.save();
    res.json({
      success: true,
      message: `Term ${term.isActive ? 'activated' : 'deactivated'} successfully`,
      data: { term }
    });
  } catch (error) {
    console.error('Toggle term status error:', error);
    res.status(500).json({ success: false, message: 'Failed to update term status' });
  }
};

export const deleteTerm = async (req, res) => {
  try {
    const term = await Term.findById(req.params.id);
    if (!term) return res.status(404).json({ success: false, message: 'Term not found' });

    const usageCount = await CommercialInvoice.countDocuments({ terms: term.termDays });
    if (usageCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete this term because it is used by ${usageCount} commercial invoice(s). Deactivate it instead.`
      });
    }

    await term.deleteOne();
    res.json({ success: true, message: 'Term deleted successfully' });
  } catch (error) {
    console.error('Delete term error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete term' });
  }
};
