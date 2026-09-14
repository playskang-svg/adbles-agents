import { google } from 'googleapis';
import fs from 'fs';
import path from 'path';
import { Logger } from '../utils/logger';

const logger = new Logger();

class BackupService {
    private drive: any;

    constructor(auth: any) {
        this.drive = google.drive({ version: 'v3', auth });
    }

    async backupFile(filePath: string, folderId: string) {
        try {
            const fileMetadata = {
                name: path.basename(filePath),
                parents: [folderId],
            };

            const media = {
                mimeType: 'application/octet-stream',
                body: fs.createReadStream(filePath),
            };

            const response = await this.drive.files.create({
                resource: fileMetadata,
                media: media,
                fields: 'id',
            });

            logger.info(`File backed up successfully: ${response.data.id}`);
        } catch (error) {
            logger.error(`Error backing up file: ${error.message}`);
        }
    }

    async backupDirectory(directoryPath: string, folderId: string) {
        try {
            const files = fs.readdirSync(directoryPath);
            for (const file of files) {
                const filePath = path.join(directoryPath, file);
                const stat = fs.statSync(filePath);

                if (stat.isFile()) {
                    await this.backupFile(filePath, folderId);
                } else if (stat.isDirectory()) {
                    const subFolderId = await this.createFolder(file, folderId);
                    await this.backupDirectory(filePath, subFolderId);
                }
            }
        } catch (error) {
            logger.error(`Error backing up directory: ${error.message}`);
        }
    }

    async createFolder(folderName: string, parentId: string) {
        const fileMetadata = {
            name: folderName,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [parentId],
        };

        const response = await this.drive.files.create({
            resource: fileMetadata,
            fields: 'id',
        });

        logger.info(`Folder created: ${response.data.id}`);
        return response.data.id;
    }
}

export default BackupService;