// Seeds three realistic-looking databases into the configured MongoDB so the
// explorer has something interesting to browse. Idempotent: drops the seed
// databases on each run.
//
// Usage:  npm run seed                          (seeds at mongodb://localhost:27017)
//         MONGO_URI=mongodb://... npm run seed  (override)

import { MongoClient, ObjectId, Decimal128, Long, Double } from 'mongodb';
import { faker } from '@faker-js/faker';

const URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017';

faker.seed(42); // deterministic output between runs

const ECOMMERCE_DB = 'ecommerce';
const BLOG_DB = 'blog';
const ANALYTICS_DB = 'analytics';

const N_USERS = 200;
const N_PRODUCTS = 150;
const N_ORDERS = 300;
const N_AUTHORS = 25;
const N_POSTS = 80;
const N_EVENTS = 2000;

async function main() {
  const client = new MongoClient(URI);
  await client.connect();
  console.log(`[seed] connected to ${URI}`);

  try {
    await dropAndSeedEcommerce(client);
    await dropAndSeedBlog(client);
    await dropAndSeedAnalytics(client);
  } finally {
    await client.close();
  }
  console.log('[seed] done');
}

async function dropAndSeedEcommerce(client: MongoClient) {
  const db = client.db(ECOMMERCE_DB);
  await db.dropDatabase().catch(() => {});
  console.log(`[seed] ${ECOMMERCE_DB}: dropped`);

  const users = db.collection('users');
  const products = db.collection('products');
  const orders = db.collection('orders');

  // Users
  const userDocs = Array.from({ length: N_USERS }, () => {
    const _id = new ObjectId();
    const addressCount = faker.number.int({ min: 1, max: 3 });
    return {
      _id,
      name: faker.person.fullName(),
      email: faker.internet.email().toLowerCase(),
      // Some users have null phone — surfaces missing-field rendering.
      phone: faker.helpers.maybe(() => faker.phone.number(), { probability: 0.7 }) ?? null,
      isActive: faker.datatype.boolean({ probability: 0.85 }),
      tags: faker.helpers.arrayElements(
        ['vip', 'newsletter', 'beta', 'guest', 'wholesale'],
        { min: 0, max: 3 },
      ),
      addresses: Array.from({ length: addressCount }, () => ({
        label: faker.helpers.arrayElement(['home', 'work', 'shipping', 'billing']),
        line1: faker.location.streetAddress(),
        city: faker.location.city(),
        country: faker.location.countryCode(),
        zip: faker.location.zipCode(),
      })),
      preferences: {
        currency: faker.helpers.arrayElement(['USD', 'EUR', 'GBP', 'INR', 'JPY']),
        locale: faker.helpers.arrayElement(['en-US', 'en-GB', 'de-DE', 'fr-FR', 'ja-JP']),
        marketingOptIn: faker.datatype.boolean(),
      },
      createdAt: faker.date.past({ years: 3 }),
      lastLoginAt: faker.helpers.maybe(() => faker.date.recent({ days: 60 }), { probability: 0.8 }),
    };
  });
  await users.insertMany(userDocs);
  await users.createIndex({ email: 1 }, { unique: true });
  await users.createIndex({ isActive: 1 });
  console.log(`[seed] ${ECOMMERCE_DB}.users: ${userDocs.length}`);

  // Products
  const categories = ['Electronics', 'Books', 'Clothing', 'Home', 'Toys', 'Beauty', 'Sports'];
  const productDocs = Array.from({ length: N_PRODUCTS }, () => {
    const _id = new ObjectId();
    const priceCents = faker.number.int({ min: 199, max: 99999 });
    return {
      _id,
      sku: faker.string.alphanumeric({ length: 10, casing: 'upper' }),
      name: faker.commerce.productName(),
      description: faker.commerce.productDescription(),
      // Decimal128 — surfaces EJSON $numberDecimal in the table.
      price: Decimal128.fromString((priceCents / 100).toFixed(2)),
      stock: faker.number.int({ min: 0, max: 500 }),
      categories: faker.helpers.arrayElements(categories, { min: 1, max: 3 }),
      dimensions: {
        weightGrams: faker.number.int({ min: 50, max: 5000 }),
        widthMm: faker.number.int({ min: 10, max: 800 }),
        heightMm: faker.number.int({ min: 10, max: 800 }),
        depthMm: faker.number.int({ min: 10, max: 800 }),
      },
      images: Array.from({ length: faker.number.int({ min: 1, max: 4 }) }, () =>
        faker.image.urlPicsumPhotos(),
      ),
      ratings: {
        average: new Double(faker.number.float({ min: 1, max: 5, fractionDigits: 2 })),
        count: faker.number.int({ min: 0, max: 5000 }),
      },
      isPublished: faker.datatype.boolean({ probability: 0.9 }),
      createdAt: faker.date.past({ years: 2 }),
    };
  });
  await products.insertMany(productDocs);
  await products.createIndex({ sku: 1 }, { unique: true });
  await products.createIndex({ categories: 1 });
  console.log(`[seed] ${ECOMMERCE_DB}.products: ${productDocs.length}`);

  // Orders — reference users and products by ObjectId.
  const statuses = ['pending', 'paid', 'shipped', 'delivered', 'refunded', 'cancelled'] as const;
  const orderDocs = Array.from({ length: N_ORDERS }, () => {
    const _id = new ObjectId();
    const buyer = faker.helpers.arrayElement(userDocs);
    const lineCount = faker.number.int({ min: 1, max: 5 });
    const items = Array.from({ length: lineCount }, () => {
      const product = faker.helpers.arrayElement(productDocs);
      const qty = faker.number.int({ min: 1, max: 4 });
      return {
        productId: product._id,
        name: product.name,
        qty,
        unitPrice: product.price,
      };
    });
    const totalCents = items.reduce(
      (sum, item) => sum + Number(item.unitPrice.toString()) * item.qty * 100,
      0,
    );
    const status = faker.helpers.arrayElement(statuses);
    const placedAt = faker.date.past({ years: 1 });
    return {
      _id,
      userId: buyer._id,
      items,
      total: Decimal128.fromString((totalCents / 100).toFixed(2)),
      currency: buyer.preferences.currency,
      status,
      placedAt,
      shippedAt:
        status === 'shipped' || status === 'delivered'
          ? new Date(placedAt.getTime() + faker.number.int({ min: 1, max: 5 }) * 86400_000)
          : null,
      notes: faker.helpers.maybe(() => faker.lorem.sentence(), { probability: 0.2 }) ?? null,
    };
  });
  await orders.insertMany(orderDocs);
  await orders.createIndex({ userId: 1 });
  await orders.createIndex({ status: 1, placedAt: -1 });
  console.log(`[seed] ${ECOMMERCE_DB}.orders: ${orderDocs.length}`);
}

async function dropAndSeedBlog(client: MongoClient) {
  const db = client.db(BLOG_DB);
  await db.dropDatabase().catch(() => {});
  console.log(`[seed] ${BLOG_DB}: dropped`);

  const authors = db.collection('authors');
  const posts = db.collection('posts');

  const authorDocs = Array.from({ length: N_AUTHORS }, () => ({
    _id: new ObjectId(),
    name: faker.person.fullName(),
    handle: faker.internet.username().toLowerCase(),
    bio: faker.lorem.paragraph(),
    social: {
      twitter: faker.helpers.maybe(() => faker.internet.username(), { probability: 0.6 }),
      github: faker.helpers.maybe(() => faker.internet.username(), { probability: 0.7 }),
      website: faker.helpers.maybe(() => faker.internet.url(), { probability: 0.4 }),
    },
    joinedAt: faker.date.past({ years: 5 }),
  }));
  await authors.insertMany(authorDocs);
  await authors.createIndex({ handle: 1 }, { unique: true });
  console.log(`[seed] ${BLOG_DB}.authors: ${authorDocs.length}`);

  const tagsPool = ['javascript', 'mongodb', 'react', 'devops', 'rust', 'design', 'ai', 'career'];
  const postDocs = Array.from({ length: N_POSTS }, () => {
    const author = faker.helpers.arrayElement(authorDocs);
    const commentCount = faker.number.int({ min: 0, max: 8 });
    const publishedAt = faker.date.past({ years: 2 });
    return {
      _id: new ObjectId(),
      authorId: author._id,
      authorName: author.name,
      title: faker.lorem.sentence({ min: 4, max: 9 }).replace(/\.$/, ''),
      slug: faker.lorem.slug(),
      body: faker.lorem.paragraphs(faker.number.int({ min: 3, max: 8 }), '\n\n'),
      tags: faker.helpers.arrayElements(tagsPool, { min: 1, max: 4 }),
      published: faker.datatype.boolean({ probability: 0.85 }),
      publishedAt,
      stats: {
        views: faker.number.int({ min: 0, max: 50_000 }),
        likes: faker.number.int({ min: 0, max: 2000 }),
        // Long for big-int territory.
        bytesServed: Long.fromNumber(faker.number.int({ min: 1000, max: 10_000_000 })),
      },
      comments: Array.from({ length: commentCount }, () => {
        const commenter = faker.helpers.arrayElement(authorDocs);
        return {
          authorId: commenter._id,
          author: commenter.name,
          body: faker.lorem.sentences(faker.number.int({ min: 1, max: 3 })),
          postedAt: new Date(publishedAt.getTime() + faker.number.int({ min: 1000, max: 30 * 86400_000 })),
        };
      }),
    };
  });
  await posts.insertMany(postDocs);
  await posts.createIndex({ authorId: 1 });
  await posts.createIndex({ tags: 1 });
  await posts.createIndex({ publishedAt: -1 });
  console.log(`[seed] ${BLOG_DB}.posts: ${postDocs.length}`);
}

async function dropAndSeedAnalytics(client: MongoClient) {
  const db = client.db(ANALYTICS_DB);
  await db.dropDatabase().catch(() => {});
  console.log(`[seed] ${ANALYTICS_DB}: dropped`);

  const events = db.collection('events');
  const eventTypes = ['page_view', 'click', 'signup', 'purchase', 'error', 'feature_flag_eval'];

  // Heterogeneous shape on purpose — varies per eventType so the table preview
  // hits the "messy keys" case the user warned about.
  const eventDocs = Array.from({ length: N_EVENTS }, () => {
    const type = faker.helpers.arrayElement(eventTypes);
    const base = {
      _id: new ObjectId(),
      type,
      ts: faker.date.recent({ days: 30 }),
      userId: faker.helpers.maybe(() => new ObjectId(), { probability: 0.85 }) ?? null,
      sessionId: faker.string.uuid(),
    };

    switch (type) {
      case 'page_view':
        return {
          ...base,
          path: faker.helpers.arrayElement(['/', '/products', '/about', '/checkout', '/login']),
          referrer: faker.helpers.maybe(() => faker.internet.url(), { probability: 0.5 }),
          durationMs: faker.number.int({ min: 200, max: 60_000 }),
        };
      case 'click':
        return {
          ...base,
          target: faker.helpers.arrayElement(['cta-buy', 'nav-home', 'menu-toggle', 'logout']),
          coords: { x: faker.number.int({ min: 0, max: 1920 }), y: faker.number.int({ min: 0, max: 1080 }) },
        };
      case 'signup':
        return { ...base, plan: faker.helpers.arrayElement(['free', 'pro', 'team']) };
      case 'purchase':
        return {
          ...base,
          amount: Decimal128.fromString(faker.commerce.price({ min: 5, max: 500 })),
          currency: faker.helpers.arrayElement(['USD', 'EUR', 'GBP']),
          itemCount: faker.number.int({ min: 1, max: 8 }),
        };
      case 'error':
        return {
          ...base,
          message: faker.hacker.phrase(),
          stack: Array.from({ length: faker.number.int({ min: 2, max: 6 }) }, () =>
            `at ${faker.system.fileName()}:${faker.number.int({ min: 1, max: 500 })}`,
          ),
          severity: faker.helpers.arrayElement(['debug', 'info', 'warn', 'error', 'fatal']),
        };
      case 'feature_flag_eval':
        return {
          ...base,
          flag: faker.helpers.arrayElement(['new-checkout', 'dark-mode', 'beta-search']),
          value: faker.datatype.boolean(),
        };
      default:
        return base;
    }
  });
  await events.insertMany(eventDocs);
  await events.createIndex({ ts: -1 });
  await events.createIndex({ type: 1, ts: -1 });
  await events.createIndex({ userId: 1 });
  console.log(`[seed] ${ANALYTICS_DB}.events: ${eventDocs.length}`);
}

main().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
