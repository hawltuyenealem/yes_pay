import { getDatabasePath } from './connection.js';
import { runMigrations, getMigrationStatus, resetDatabase } from './migrator.js';
const command = process.argv[2] || 'status';
console.log(`=== YES PAY ETHIOPIA DATABASE CLI ===`);
console.log(`Database: ${getDatabasePath()}`);
console.log(`Command:  ${command}\n`);
switch (command) {
    case 'migrate': {
        console.log('Running pending migrations...');
        const result = runMigrations();
        if (result.appliedCount === 0) {
            console.log('✓ Database is up to date. No pending migrations.');
        }
        else {
            console.log(`✓ Successfully applied ${result.appliedCount} migration(s):`);
            result.appliedMigrations.forEach((m) => console.log(`  - ${m}`));
        }
        break;
    }
    case 'status': {
        const status = getMigrationStatus();
        console.log('Migration Status:');
        console.log('------------------------------------------------------------');
        console.log('Status     | Migration Name');
        console.log('------------------------------------------------------------');
        status.forEach((s) => {
            const state = s.applied ? '✓ APPLIED ' : '⏳ PENDING ';
            const appliedDate = s.applied_at
                ? ` (applied ${new Date(s.applied_at * 1000).toISOString()})`
                : '';
            console.log(`${state} | ${s.name}${appliedDate}`);
        });
        console.log('------------------------------------------------------------');
        break;
    }
    case 'reset': {
        console.log('Resetting database...');
        resetDatabase();
        console.log('✓ Database reset and migrated successfully.');
        break;
    }
    case 'seed': {
        console.log('Ensuring migrations and seed data are applied...');
        runMigrations();
        console.log('✓ Seed data verified.');
        break;
    }
    default:
        console.log(`Unknown command: ${command}`);
        console.log('Available commands: migrate, status, reset, seed');
        process.exit(1);
}
