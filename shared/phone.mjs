export function kenyaPhone(input) {
  if (typeof input !== 'string' || input.length > 32 || !/^[+() 0-9-]+$/.test(input)) return null;
  const phone = input.replaceAll(/[() -]/g, '');
  const local = /^(?:\+254|254|0)([17]\d{8})$/.exec(phone);
  return local ? '+254' + local[1] : null;
}
