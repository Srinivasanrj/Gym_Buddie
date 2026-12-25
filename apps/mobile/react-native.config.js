// Android reads text with ML Kit, iPhone with Apple's own reader. Neither phone gets the other one.
module.exports = { dependencies: { 'rn-mlkit-ocr': { platforms: { ios: null } } } };
