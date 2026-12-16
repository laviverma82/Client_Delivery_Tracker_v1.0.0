import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CandidatesService } from './candidates.service';

@Injectable()
export class CandidatesScheduler {
  private readonly logger = new Logger(CandidatesScheduler.name);

  constructor(private readonly candidates: CandidatesService) {}

  /** Daily IST morning window: move expired billable placements to Bench. */
  @Cron('15 0 * * *', { timeZone: 'Asia/Kolkata' })
  async reconcileExpiredPlacements() {
    try {
      const moved = await this.candidates.reconcileExpiredPlacements();
      if (moved > 0) {
        this.logger.log(`Moved ${moved} expired placement(s) to Bench`);
      }
    } catch (err) {
      this.logger.error(
        'Failed to reconcile expired placements',
        err instanceof Error ? err.stack : String(err),
      );
    }
  }
}
