type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Bangla text for the browser's built-in form checks (required, min, max, …). */
export function bnValidityMessage(el: Field): string {
  const v = el.validity;
  const type = el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase();
  const attr = (name: string) => el.getAttribute(name) ?? '';
  if (v.valueMissing) {
    if (type === 'select' || type === 'select-one') return 'তালিকা থেকে একটি বেছে নিন';
    if (type === 'checkbox') return 'এখানে টিক দিন';
    if (type === 'file') return 'একটি ফাইল বেছে নিন';
    if (type === 'date') return 'তারিখ দিন';
    if (type === 'month') return 'মাস বেছে নিন';
    return 'এই ঘরটি পূরণ করুন';
  }
  if (v.badInput) return type === 'number' ? 'শুধু সংখ্যা লিখুন' : type === 'date' ? 'সঠিক তারিখ দিন' : 'সঠিক মান দিন';
  if (v.typeMismatch) return type === 'email' ? 'সঠিক ইমেইল ঠিকানা দিন' : type === 'url' ? 'সঠিক লিংক দিন (https://…)' : 'সঠিক মান দিন';
  if (v.rangeUnderflow) return type === 'date' ? `${attr('min')} বা তার পরের তারিখ দিন` : `${attr('min')} বা তার বেশি দিন`;
  if (v.rangeOverflow) return type === 'date' ? `${attr('max')} বা তার আগের তারিখ দিন` : `${attr('max')} বা তার কম দিন`;
  if (v.stepMismatch) {
    const step = Number(attr('step') || 1);
    return step >= 1 ? 'পূর্ণ সংখ্যা লিখুন (দশমিক নয়)' : 'সর্বোচ্চ দুই দশমিক ঘর পর্যন্ত দিন (যেমন 12.50)';
  }
  if (v.tooShort) return `অন্তত ${attr('minlength')} অক্ষর লিখুন (এখন ${el.value.length})`;
  if (v.tooLong) return `সর্বোচ্চ ${attr('maxlength')} অক্ষর লেখা যাবে`;
  if (v.patternMismatch) return el.title || 'সঠিক ফরম্যাটে লিখুন';
  return 'সঠিক মান দিন';
}

/**
 * Makes a form speak Bangla: replaces the browser's English validation bubbles,
 * marks bad fields with aria-invalid (styled red) and clears the mark as the
 * user fixes them. Returns a cleanup function.
 */
export function attachBanglaValidation(form: HTMLFormElement): () => void {
  const isField = (t: EventTarget | null): t is Field =>
    t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;
  const onInvalid = (e: Event) => {
    if (!isField(e.target)) return;
    e.target.setCustomValidity('');
    if (!e.target.validity.valid) e.target.setCustomValidity(bnValidityMessage(e.target));
    e.target.setAttribute('aria-invalid', 'true');
  };
  const onEdit = (e: Event) => {
    if (!isField(e.target)) return;
    e.target.setCustomValidity('');
    if (e.target.getAttribute('aria-invalid') === 'true' && e.target.checkValidity()) e.target.removeAttribute('aria-invalid');
  };
  form.addEventListener('invalid', onInvalid, true);
  form.addEventListener('input', onEdit);
  form.addEventListener('change', onEdit);
  return () => {
    form.removeEventListener('invalid', onInvalid, true);
    form.removeEventListener('input', onEdit);
    form.removeEventListener('change', onEdit);
  };
}
