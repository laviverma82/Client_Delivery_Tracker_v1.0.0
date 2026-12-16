import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { FinanceService } from './finance.service';
import {
  UpsertClientFinanceDto,
  UpsertEmployeeCostDto,
} from './dto/finance.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@ApiTags('finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.FINANCE_OWNER)
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('dashboard')
  dashboard(
    @CurrentUser() user: AuthUser,
    @Query('costCenter') costCenter?: string,
    @Query('category') category?: string,
    @Query('status') status?: string,
  ) {
    return this.finance.dashboard(user, { costCenter, category, status });
  }

  @Get('employees')
  listEmployees(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('q') q?: string,
    @Query('costCenter') costCenter?: string,
  ) {
    return this.finance.listEmployees(
      user,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 20,
      q,
      costCenter,
    );
  }

  @Get('employees/:candidateId')
  getEmployee(
    @CurrentUser() user: AuthUser,
    @Param('candidateId', ParseUUIDPipe) candidateId: string,
  ) {
    return this.finance.getEmployee(user, candidateId);
  }

  @Put('employees/:candidateId/cost')
  upsertEmployeeCost(
    @CurrentUser() user: AuthUser,
    @Param('candidateId', ParseUUIDPipe) candidateId: string,
    @Body() dto: UpsertEmployeeCostDto,
  ) {
    return this.finance.upsertEmployeeCost(user, candidateId, dto);
  }

  @Get('clients')
  listClients(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('q') q?: string,
    @Query('costCenter') costCenter?: string,
  ) {
    return this.finance.listClients(
      user,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 20,
      q,
      costCenter,
    );
  }

  @Get('clients/:clientId')
  getClient(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.finance.getClient(user, clientId);
  }

  @Put('clients/:clientId/finance')
  upsertClientFinance(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: UpsertClientFinanceDto,
  ) {
    return this.finance.upsertClientFinance(user, clientId, dto);
  }
}
