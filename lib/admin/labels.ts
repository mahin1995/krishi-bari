import type { OrderStatus } from '@/lib/services/orders';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'অপেক্ষমাণ', CONFIRMED: 'নিশ্চিত', SHIPPED: 'পাঠানো হয়েছে', DELIVERED: 'ডেলিভারি হয়েছে', CANCELLED: 'বাতিল',
};
/** Button text for moving an order to that status. */
export const ORDER_ACTION_LABELS: Record<OrderStatus, string> = {
  PENDING: 'অপেক্ষমাণ করুন', CONFIRMED: 'নিশ্চিত করুন', SHIPPED: 'পাঠানো হয়েছে', DELIVERED: 'ডেলিভারি হয়েছে', CANCELLED: 'বাতিল করুন',
};
