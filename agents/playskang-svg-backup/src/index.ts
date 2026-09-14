import { google } from 'googleapis';
import { BackupService } from './services/backupService';
import { GoogleDriveService } from './services/googleDriveService';
import { logger } from './utils/logger';

const backupService = new BackupService();
const googleDriveService = new GoogleDriveService();

async function main() {
    try {
        // Fetch all active repositories from the playskang-svg account
        const repositories = await backupService.fetchActiveRepositories('playskang-svg');

        // Create a backup of the necessary files
        const backupData = await backupService.createBackup(repositories);

        // Upload the backup to Google Drive
        await googleDriveService.uploadBackup(backupData);

        logger.info('Backup completed successfully.');
    } catch (error) {
        logger.error('Error during backup process:', error);
    }
}

main();