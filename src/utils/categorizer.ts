import type { Category, TransactionType } from '@/types';
import { normalizeDescription } from './duplicateDetection';

interface RuleEntry {
  keywords: string[];
  categoryName: string;
  type: TransactionType;
}

const BUILTIN_RULES: RuleEntry[] = [
  // Expense rules tailored for Indian & global statements
  {
    keywords: ['zomato', 'swiggy', 'eatsure', 'dominos', 'pizza', 'kfc', 'mcdonald', 'starbucks', 'cafe', 'restaurant', 'biryani', 'bakery', 'dining', 'tea', 'coffee', 'chai'],
    categoryName: 'Food',
    type: 'expense',
  },
  {
    keywords: ['blinkit', 'zepto', 'instamart', 'bigbasket', 'dmart', 'reliance smart', 'more supermarket', 'grocery', 'kirana', 'vegetables', 'milk', 'dairy', 'fresh'],
    categoryName: 'Groceries',
    type: 'expense',
  },
  {
    keywords: ['uber', 'ola', 'rapido', 'irctc', 'metro', 'makemytrip', 'goibibo', 'indigo', 'air india', 'vistara', 'redbus', 'toll', 'fastag', 'auto', 'cab', 'train', 'flight'],
    categoryName: 'Travel',
    type: 'expense',
  },
  {
    keywords: ['indian oil', 'iocl', 'hpcl', 'bpcl', 'bharat petroleum', 'hindustan petroleum', 'shell', 'nayara', 'petrol', 'diesel', 'fuel', 'cng', 'ev charging'],
    categoryName: 'Fuel',
    type: 'expense',
  },
  {
    keywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'meesho', 'tata cliq', 'croma', 'decathlon', 'ikea', 'mall', 'retail', 'electronics', 'clothes'],
    categoryName: 'Shopping',
    type: 'expense',
  },
  {
    keywords: ['bookmyshow', 'pvr', 'inox', 'cinema', 'movie', 'gaming', 'steam', 'playstation', 'concert', 'bowling', 'amusement'],
    categoryName: 'Entertainment',
    type: 'expense',
  },
  {
    keywords: ['electricity', 'bescom', 'tata power', 'adani electricity', 'mseb', 'torrent power', 'water bill', 'gas bill', 'indane', 'bharatgas', 'hp gas', 'jio', 'airtel', 'vi ', 'vodafone', 'bsnl', 'broadband', 'act fibernet', 'recharge', 'dth', 'tata play', 'bbps'],
    categoryName: 'Bills & Utilities',
    type: 'expense',
  },
  {
    keywords: ['rent', 'nobroker', 'mygate', 'maintenance', 'society', 'landlord', 'pg ', 'hostel'],
    categoryName: 'Rent',
    type: 'expense',
  },
  {
    keywords: ['apollo', 'pharmeasy', '1mg', 'netmeds', 'medplus', 'hospital', 'clinic', 'doctor', 'pharmacy', 'diagnostic', 'pathology', 'medical', 'health', 'dental'],
    categoryName: 'Health',
    type: 'expense',
  },
  {
    keywords: ['udemy', 'coursera', 'byjus', 'unacademy', 'tuition', 'college', 'school', 'university', 'exam', 'books', 'stationery', 'fees'],
    categoryName: 'Education',
    type: 'expense',
  },
  {
    keywords: ['netflix', 'spotify', 'youtube', 'prime video', 'hotstar', 'disney', 'apple', 'icloud', 'google one', 'chatgpt', 'openai', 'subscription', 'audible', 'sony liv', 'zee5'],
    categoryName: 'Subscriptions',
    type: 'expense',
  },
  {
    keywords: ['salon', 'urban company', 'barber', 'spa', 'grooming', 'cosmetics', 'sephora', 'gym', 'fitness', 'cult'],
    categoryName: 'Personal Care',
    type: 'expense',
  },
  // Income rules
  {
    keywords: ['salary', 'payroll', 'stipend', 'wages', 'neft cr salary'],
    categoryName: 'Salary',
    type: 'income',
  },
  {
    keywords: ['freelance', 'consulting', 'upwork', 'fiverr', 'invoice'],
    categoryName: 'Freelance',
    type: 'income',
  },
  {
    keywords: ['interest credit', 'int.pd', 'sb int', 'fd interest', 'dividend', 'interest'],
    categoryName: 'Interest',
    type: 'income',
  },
  {
    keywords: ['refund', 'reversal', 'cashback', 'reimbursement', 'chargeback'],
    categoryName: 'Refund',
    type: 'income',
  },
];

export function extractMerchantKey(description: string): string {
  const norm = normalizeDescription(description)
    .replace(/\b(upi|imps|neft|rtgs|pos|atm|txn|ref|no|id|paytm|gpay|phonepe|okaxis|okhdfcbank|okicici|oksbi|ybl|ibl)\b/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return norm.split(' ').slice(0, 3).join(' ');
}

export function suggestCategory(
  description: string,
  type: TransactionType,
  categories: Category[],
  learnedRules: Record<string, string> = {}
): { categoryId: string | null; categoryName: string } {
  const normDesc = normalizeDescription(description);
  const typeCategories = categories.filter((c) => c.type === type);

  // 1. Check learned user category choices first
  const merchantKey = extractMerchantKey(description);
  if (merchantKey && learnedRules[merchantKey]) {
    const matched = typeCategories.find((c) => c.id === learnedRules[merchantKey]);
    if (matched) {
      return { categoryId: matched.id, categoryName: matched.name };
    }
  }
  for (const [pattern, catId] of Object.entries(learnedRules)) {
    if (pattern && normDesc.includes(pattern)) {
      const matched = typeCategories.find((c) => c.id === catId);
      if (matched) {
        return { categoryId: matched.id, categoryName: matched.name };
      }
    }
  }

  // 2. Built-in rule-based categorization
  for (const rule of BUILTIN_RULES) {
    if (rule.type !== type) continue;
    if (rule.keywords.some((kw) => normDesc.includes(kw))) {
      const matched = typeCategories.find(
        (c) => c.name.toLowerCase() === rule.categoryName.toLowerCase()
      );
      if (matched) {
        return { categoryId: matched.id, categoryName: matched.name };
      }
    }
  }

  // 3. Fallback category
  const fallbackName = type === 'income' ? 'Other Income' : 'Miscellaneous';
  const fallback =
    typeCategories.find((c) => c.name.toLowerCase() === fallbackName.toLowerCase()) ??
    typeCategories[0] ??
    null;

  return {
    categoryId: fallback?.id ?? null,
    categoryName: fallback?.name ?? fallbackName,
  };
}

export function inferPaymentMethod(description: string): string {
  const lower = description.toLowerCase();
  if (lower.includes('upi') || lower.includes('@ok') || lower.includes('@ybl') || lower.includes('gpay') || lower.includes('phonepe') || lower.includes('paytm')) {
    return 'UPI';
  }
  if (lower.includes('credit card') || lower.includes('cc ')) {
    return 'Credit Card';
  }
  if (lower.includes('debit card') || lower.includes('pos') || lower.includes('atm')) {
    return 'Debit Card';
  }
  if (lower.includes('neft') || lower.includes('imps') || lower.includes('rtgs')) {
    return 'Bank Transfer';
  }
  if (lower.includes('cash')) {
    return 'Cash';
  }
  return 'Bank Transfer';
}
