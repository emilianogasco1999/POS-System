import { z } from 'zod';
import { PRODUCT_STATION } from '../constants/enums.js';

export const kdsStationSchema = z.enum(PRODUCT_STATION);

export const kdsQuerySchema = z.object({ station: kdsStationSchema });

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
  channel: 'pos' | 'web';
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
  productName: string;
  quantity: number;
  readyAt: string;
}

export interface KdsBoard {
  station: z.infer<typeof kdsStationSchema>;
  tickets: KdsTicket[];
  recentlyReady: KdsRecentItem[];
}
