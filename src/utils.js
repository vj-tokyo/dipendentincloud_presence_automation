const crypto = require('crypto');

function createJobId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isHoliday(dateObj, holidays) {
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const today = `${yyyy}-${mm}-${dd}`;
  return holidays.includes(today);
}

module.exports = {
  createJobId,
  sleep,
  isHoliday
};
