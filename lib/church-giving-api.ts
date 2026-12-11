/**
 * Giving to a religious organisation: what the organisation's administrator sees and
 * manages. Members give from the Kastaem app, from their wallet; every gift here is money
 * that actually arrived in the organisation's wallet.
 *
 * Amounts are KES strings ("1250.00"). Dates are YYYY-MM-DD in the organisation's timezone.
 */

import { graphql } from './graphql';

export { formatKes } from './ticketing-api';

export interface GivingFund {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  totalKes: string;
  giftCount: number;
}

export interface GivingSummary {
  totalKes: string;
  giftCount: number;
  giverCount: number;
  anonymousKes: string;
  byFund: { fundId: string; name: string; totalKes: string; giftCount: number }[];
  byDay: { date: string; totalKes: string }[];
  timeZone: string;
}

export interface Gift {
  id: string;
  fundName: string;
  amountKes: string;
  givenAt: string;
  isAnonymous: boolean;
  /** Null when anonymous */
  giverId: string | null;
  /** Null when anonymous */
  giverName: string | null;
  note: string | null;
  reference: string;
}

export interface GiverStatement {
  giverName: string;
  year: number;
  totalKes: string;
  gifts: Gift[];
}

const FUND_FIELDS = 'id name description isActive totalKes giftCount';
const GIFT_FIELDS = 'id fundName amountKes givenAt isAnonymous giverId giverName note reference';

export async function getGivingFunds(): Promise<GivingFund[]> {
  const data = await graphql<{ givingFunds: GivingFund[] }>(`query GivingFunds { givingFunds { ${FUND_FIELDS} } }`);
  return data.givingFunds;
}

/** Starts giving with funds suited to the organisation (a church: Tithe, Offering…). */
export async function setUpGiving(): Promise<GivingFund[]> {
  const data = await graphql<{ setUpGiving: GivingFund[] }>(`mutation SetUpGiving { setUpGiving { ${FUND_FIELDS} } }`);
  return data.setUpGiving;
}

export async function createGivingFund(name: string, description?: string): Promise<GivingFund> {
  const data = await graphql<{ createGivingFund: GivingFund }>(
      `mutation CreateGivingFund($name: String!, $description: String) {
        createGivingFund(name: $name, description: $description) { ${FUND_FIELDS} }
      }`,
      { name, description: description || null },
  );
  return data.createGivingFund;
}

/** An empty description clears it; leave a field out to keep it. */
export async function updateGivingFund(
    id: string,
    changes: { name?: string; description?: string; isActive?: boolean },
): Promise<GivingFund> {
  const data = await graphql<{ updateGivingFund: GivingFund }>(
      `mutation UpdateGivingFund($id: ID!, $name: String, $description: String, $isActive: Boolean) {
        updateGivingFund(id: $id, name: $name, description: $description, isActive: $isActive) { ${FUND_FIELDS} }
      }`,
      { id, ...changes },
  );
  return data.updateGivingFund;
}

export async function getGivingSummary(from: string, to: string): Promise<GivingSummary> {
  const data = await graphql<{ givingSummary: GivingSummary }>(
      `query GivingSummary($from: String!, $to: String!) {
        givingSummary(from: $from, to: $to) {
          totalKes giftCount giverCount anonymousKes timeZone
          byFund { fundId name totalKes giftCount }
          byDay { date totalKes }
        }
      }`,
      { from, to },
  );
  return data.givingSummary;
}

export async function getGifts(
    from: string,
    to: string,
    options: { fundId?: string; limit?: number; offset?: number } = {},
): Promise<{ items: Gift[]; total: number }> {
  const data = await graphql<{ gifts: { items: Gift[]; total: number } }>(
      `query Gifts($from: String!, $to: String!, $fundId: ID, $limit: Int, $offset: Int) {
        gifts(from: $from, to: $to, fundId: $fundId, limit: $limit, offset: $offset) { total items { ${GIFT_FIELDS} } }
      }`,
      { from, to, fundId: options.fundId || null, limit: options.limit ?? 50, offset: options.offset ?? 0 },
  );
  return data.gifts;
}

export async function getGiverStatement(giverId: string, year: number): Promise<GiverStatement> {
  const data = await graphql<{ giverStatement: GiverStatement }>(
      `query GiverStatement($giverId: ID!, $year: Int!) {
        giverStatement(giverId: $giverId, year: $year) { giverName year totalKes gifts { ${GIFT_FIELDS} } }
      }`,
      { giverId, year },
  );
  return data.giverStatement;
}

export async function getGivingQr(): Promise<{ institutionName: string; accountNumber: string; svg: string }> {
  const data = await graphql<{ givingQr: { institutionName: string; accountNumber: string; svg: string } }>(
      `query GivingQr { givingQr { institutionName accountNumber svg } }`,
  );
  return data.givingQr;
}

/** A new giving QR code; the old one, printed copies included, stops working at once. */
export async function replaceGivingQr(): Promise<{ institutionName: string; accountNumber: string; svg: string }> {
  const data = await graphql<{ replaceGivingQr: { institutionName: string; accountNumber: string; svg: string } }>(
      `mutation ReplaceGivingQr { replaceGivingQr { institutionName accountNumber svg } }`,
  );
  return data.replaceGivingQr;
}
