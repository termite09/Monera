export class DriveAuthError extends Error {
  constructor() {
    super("Google Drive authentication expired — please sign in again");
    this.name = "DriveAuthError";
  }
}

/**
 * Google signed the user in without Monera's Drive permission (the Drive box
 * left unticked on Google's screen). Trying again can't help: only signing in
 * again and allowing Drive access can.
 */
export class DriveScopeError extends Error {
  constructor() {
    super("Monera wasn't given access to its files in Google Drive");
    this.name = "DriveScopeError";
  }
}
