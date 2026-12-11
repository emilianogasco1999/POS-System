import path from 'node:path';
import readline from 'node:readline';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { platformLoginSchema } from '@tano/shared';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ override: true });

const MIN_PASSWORD_LENGTH = 10;

function readFlag(name: string): string | undefined {
  const args = process.argv.slice(2);
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

/** Reads a line from the terminal without echoing what is typed. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('No terminal available: set PLATFORM_ADMIN_PASSWORD instead.'));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const muted = rl as unknown as { _writeToOutput: (s: string) => void };
    muted._writeToOutput = (s: string) => {
      if (s.includes(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main(): Promise<void> {
  const email = readFlag('email');
  const name = readFlag('name');
  if (!email || !name) {
    throw new Error(
      'Usage: pnpm platform:create-admin -- --email <email> --name <name>  (password from PLATFORM_ADMIN_PASSWORD or prompt)',
    );
  }
  const parsed = platformLoginSchema.shape.email.safeParse(email);
  if (!parsed.success) throw new Error('Invalid email address.');
  if (name.trim().length === 0 || name.trim().length > 80) throw new Error('Name must be 1 to 80 characters.');

  const password = process.env.PLATFORM_ADMIN_PASSWORD ?? (await promptHidden('Password: '));
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const prisma = new PrismaClient();
  try {
    const normalized = parsed.data.toLowerCase();
    const existing = await prisma.platformAdmin.findUnique({ where: { email: normalized } });
    if (existing) throw new Error(`A platform admin with email ${normalized} already exists.`);
    const admin = await prisma.platformAdmin.create({
      data: { email: normalized, name: name.trim(), passwordHash: await bcrypt.hash(password, 10) },
    });
    console.log(`Platform admin created: #${admin.id} ${admin.email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
