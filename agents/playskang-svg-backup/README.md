# playskang-svg-backup — Google Drive Backup Agent

This project implements a Google Drive backup agent for the `playskang-svg` GitHub account. The agent automates the process of backing up repositories to Google Drive, ensuring that all necessary files are securely stored while excluding sensitive information.

## Project Structure

- **.github/agents/gdrive-backup.agent.md**: Documentation for the Google Drive backup agent, detailing its purpose, functionality, and usage instructions.
- **.github/workflows/backup-to-gdrive.yml**: Defines the GitHub Actions workflow for automating the backup process, including triggers for scheduled backups and manual execution.
- **scripts/backup-all-github-repos.sh**: Script responsible for fetching all active repositories from the `playskang-svg` account, checking their latest commits, and creating a backup of necessary files.
- **tests/test-backup.sh**: Contains tests for the backup script, ensuring that the backup process works correctly and that sensitive files are excluded as expected.
- **docs/GDRIVE_BACKUP_SETUP.md**: Provides setup instructions for configuring the Google Drive backup agent, including how to set up GitHub Secrets for authentication and any necessary environment configurations.

## Features

- Automated backups of all active repositories in the `playskang-svg` account.
- Scheduled and manual execution of backup processes via GitHub Actions.
- Exclusion of sensitive files from backups.
- Detailed manifest file documenting the backup process.

## Usage

1. **Setup Google Drive Backup Agent**: Follow the instructions in `docs/GDRIVE_BACKUP_SETUP.md` to configure the agent and set up necessary GitHub Secrets.
2. **Run Backup**: The backup process can be triggered manually or will run automatically based on the defined schedule in the GitHub Actions workflow.
3. **Verify Backups**: Check the Google Drive location specified in the configuration to ensure backups are stored correctly.

## Contributing

Contributions are welcome! Please submit a pull request or open an issue for any enhancements or bug fixes.

## License

This project is licensed under the MIT License. See the LICENSE file for more details.