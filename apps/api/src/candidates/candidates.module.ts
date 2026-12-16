import { Module } from '@nestjs/common';
import { CandidatesController } from './candidates.controller';
import { CandidatesScheduler } from './candidates.scheduler';
import { CandidatesService } from './candidates.service';

@Module({
  controllers: [CandidatesController],
  providers: [CandidatesService, CandidatesScheduler],
  exports: [CandidatesService],
})
export class CandidatesModule {}
