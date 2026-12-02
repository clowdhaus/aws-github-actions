import {randomUUID} from 'node:crypto';
import * as core from '@actions/core';
import {AssumeRoleCommand, GetCallerIdentityCommand, STSClient} from '@aws-sdk/client-sts';

interface AwsEnvValues {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  sessionToken?: string;
  maskAccountId: string;
}

function exportEnvVariables(config: AwsEnvValues): void {
  // Disable workflow commands
  const token = randomUUID();
  console.log(`::stop-commands::${token}`);

  // Export values as environment variables
  // https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-envvars.html
  core.exportVariable('AWS_ACCESS_KEY_ID', config.accessKeyId);
  core.exportVariable('AWS_SECRET_ACCESS_KEY', config.secretAccessKey);
  if (config.sessionToken) {
    core.exportVariable('AWS_SESSION_TOKEN', config.sessionToken);
  }
  core.exportVariable('AWS_DEFAULT_REGION', config.region);
  core.exportVariable('AWS_REGION', config.region);

  // Re-enable workflow commands
  console.log(`::${token}::`);
}

const run = async (): Promise<void> => {
  try {
    // Inputs:
    const region = core.getInput('aws-region', {required: true});
    const accessKeyId = core.getInput('aws-access-key-id', {required: true});
    const secretAccessKey = core.getInput('aws-secret-access-key', {required: true});
    const sessionToken = core.getInput('aws-session-token', {required: false});
    const maskAccountId = core.getInput('mask-aws-account-id', {required: false});
    // Mask credentials to prevent leaking in logs
    core.setSecret(accessKeyId);
    core.setSecret(secretAccessKey);
    if (sessionToken) {
      core.setSecret(sessionToken);
    }

    const envValues: AwsEnvValues = {
      region,
      accessKeyId,
      secretAccessKey,
      sessionToken,
      maskAccountId,
    };
    exportEnvVariables(envValues);

    const sts = new STSClient({
      apiVersion: '2011-06-15',
      customUserAgent: 'aws-github-actions-sts',
    });

    // If assuming role, assume then re-export creds to environment
    const assumeRole = core.getInput('assume-role', {required: false});
    const useAssumeRole = assumeRole !== '' && assumeRole.toLowerCase() === 'true';
    if (useAssumeRole) {
      const roleArn = core.getInput('role-arn', {required: true});
      const roleSessionName = core.getInput('role-session-name', {required: true});
      const durationSeconds = core.getInput('duration-seconds', {required: false});
      const externalId = core.getInput('external-id', {required: false});

      const params = {
        RoleArn: roleArn,
        RoleSessionName: roleSessionName,
        DurationSeconds: parseInt(durationSeconds, 10) || 900,
        ...(externalId ? {ExternalId: externalId} : {}),
      };

      const role = await sts.send(new AssumeRoleCommand(params));
      if (!role.Credentials?.AccessKeyId || !role.Credentials?.SecretAccessKey) {
        throw new Error('AssumeRole response missing credentials');
      }
      envValues.accessKeyId = role.Credentials.AccessKeyId;
      envValues.secretAccessKey = role.Credentials.SecretAccessKey;
      envValues.sessionToken = role.Credentials.SessionToken;
      core.setSecret(envValues.accessKeyId);
      core.setSecret(envValues.secretAccessKey);
      if (envValues.sessionToken) {
        core.setSecret(envValues.sessionToken);
      }
      exportEnvVariables(envValues);
    }

    // Get AWS account ID
    const identity = await sts.send(new GetCallerIdentityCommand({}));
    const accountId = identity.Account;
    core.setOutput('aws-account-id', accountId);
    if (envValues.maskAccountId.toLowerCase() !== 'false') {
      if (accountId) {
        core.setSecret(accountId);
      }
    }
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
};

run();

export default run;
