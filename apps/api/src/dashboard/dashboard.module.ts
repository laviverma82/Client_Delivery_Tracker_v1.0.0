import { Module } from '@nestjs/common';
import { CandidatesModule } from '../candidates/candidates.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [CandidatesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
