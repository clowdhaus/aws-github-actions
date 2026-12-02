import {promises as fs} from 'node:fs';
import * as core from '@actions/core';
import AwsCli from '@aws-github-actions/awscli-core';
import stringArgv from 'string-argv';

const run = async (): Promise<void> => {
  try {
    // Inputs:
    const localPath = core.getInput('local-path', {required: true});
    const stat = await fs.lstat(localPath);
    if (!stat.isDirectory()) {
      throw new Error('sync API synchronizes a directory, not a single file');
    }
    const bucketName = core.getInput('bucket-name', {required: true});
    const pathPrefix = core.getInput('path-prefix', {required: false});
    const args = stringArgv(core.getInput('args', {required: false}).trim());

    const s3Uri = `s3://${bucketName}/${pathPrefix}`;
    const Aws = await AwsCli.getOrInstall();
    await Aws.call(['s3', 'sync', localPath, s3Uri, ...args]);
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
};

run();

export default run;
