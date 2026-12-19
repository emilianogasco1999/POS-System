import { z } from 'zod';
import { FULFILLMENT_TYPE, ORDER_CHANNEL, ORDER_STATUS, PREP_STATUS, PRODUCT_STATION } from '../constants/enums.js';
import type { OrderOrigin } from '../constants/order-origin.js';

export const kdsStationSchema = z.enum(PRODUCT_STATION);

export const kdsQuerySchema = z.object({ station: kdsStationSchema });

export const kdsTrackingQuerySchema = z.object({
  cashShiftId: z.coerce.number().int().positive().optional(),
});

export interface KdsItem {
  id: number;
  productName: string;
  quantity: number;
  note: string | null;
  sentAt: string;
}

/** One comanda: the pending items of a station in a single order. */
export interface KdsTicket {
  orderId: number;
  ticketNumber: number;
  label: string;
  origin: OrderOrigin;
  channel: 'pos' | 'web';
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  tableName: string | null;
  accountName: string | null;
  createdAt: string;
  oldestSentAt: string;
  waitingMinutes: number;
  items: KdsItem[];
}

export interface KdsRecentItem {
  id: number;
  orderId: number;
  ticketNumber: number;
  label: string;
  origin: OrderOrigin;
  productName: string;
  quantity: number;
  prepStatus: 'ready' | 'picked_up';
  readyAt: string;
  pickedUpAt: string | null;
  pickedUpByName: string | null;
}

export interface KdsBoard {
  station: z.infer<typeof kdsStationSchema>;
  tickets: KdsTicket[];
  recentlyReady: KdsRecentItem[];
}

export interface TrackedItemOperator {
  id: number;
  name: string;
}

export interface TrackedOrderItem {
  id: number;
  productName: string;
  quantity: number;
  note: string | null;
  station: (typeof PRODUCT_STATION)[number];
  prepStatus: (typeof PREP_STATUS)[number];
  sentAt: string;
  readyAt: string | null;
  pickedUpAt: string | null;
  pickedUpBy: TrackedItemOperator | null;
  deliveredAt: string | null;
  deliveredBy: TrackedItemOperator | null;
}

export interface TrackedOrder {
  id: number;
  ticketNumber: number;
  status: (typeof ORDER_STATUS)[number];
  channel: (typeof ORDER_CHANNEL)[number];
  fulfillment: (typeof FULFILLMENT_TYPE)[number] | null;
  origin: OrderOrigin;
  label: string;
  customerName: string | null;
  cashShiftId: number | null;
  cashRegisterName: string | null;
  createdBy: TrackedItemOperator | null;
  createdAt: string;
  items: TrackedOrderItem[];
}

export interface CajaTrackingBoard {
  readyItemsCount: number;
  activeOrdersCount: number;
  orders: TrackedOrder[];
}
