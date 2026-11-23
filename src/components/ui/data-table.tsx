'use client'

import * as React from 'react'
import {
	ColumnDef,
	flexRender,
	getCoreRowModel,
	useReactTable,
	getPaginationRowModel,
	SortingState,
	getSortedRowModel,
	ColumnFiltersState,
	getFilteredRowModel,
	getExpandedRowModel,
	type Row
} from '@tanstack/react-table'
import { ChevronRight } from 'lucide-react'

import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface DataTableProps<TData, TValue> {
	columns: ColumnDef<TData, TValue>[]
	data: TData[]
	filter?: { prompt: string; column: string }
	headerSlot?: React.ReactNode
	/**
	 * Optional detail panel for a row (e.g. the individual weeks behind a
	 * grouped topic). Rows it returns content for get an expand chevron.
	 */
	renderExpanded?: (row: TData) => React.ReactNode
	/** Optional section label; a header row is drawn whenever it changes. */
	groupLabel?: (row: TData) => string
}

/** Chevron toggle for a row — usable inside any column's cell. */
export function RowExpandToggle<TData>({ row, label }: { row: Row<TData>; label?: string }) {
	if (!row.getCanExpand()) return null
	const open = row.getIsExpanded()
	return (
		<button
			type='button'
			onClick={row.getToggleExpandedHandler()}
			aria-expanded={open}
			aria-label={label ?? (open ? 'Hide details' : 'Show details')}
			className='inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground'
		>
			<ChevronRight className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} />
		</button>
	)
}

export function DataTable<TData, TValue>({
	columns,
	data,
	filter,
	headerSlot,
	renderExpanded,
	groupLabel
}: DataTableProps<TData, TValue>) {
	const [sorting, setSorting] = React.useState<SortingState>([])
	const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
		[]
	)

	const table = useReactTable({
		data,
		columns,
		getCoreRowModel: getCoreRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		onSortingChange: setSorting,
		getSortedRowModel: getSortedRowModel(),
		onColumnFiltersChange: setColumnFilters,
		getFilteredRowModel: getFilteredRowModel(),
		getExpandedRowModel: getExpandedRowModel(),
		getRowCanExpand: (row) => !!renderExpanded && renderExpanded(row.original) != null,
		state: {
			sorting,
			columnFilters
		}
	})

	return (
		<div>
			{(filter || headerSlot) && (
				<div className='flex items-center justify-between py-4 mx-auto'>
					{filter && (
						<Input
							placeholder={filter.prompt}
							value={
								(table.getColumn(filter.column)?.getFilterValue() as string) ?? ''
							}
							onChange={(event) =>
								table.getColumn(filter.column)?.setFilterValue(event.target.value)
							}
							className='max-w-sm'
						/>
					)}
					{headerSlot}
				</div>
			)}
			<div className='rounded-md border p-8'>
				<Table>
					<TableHeader>
						{table.getHeaderGroups().map((headerGroup) => (
							<TableRow key={headerGroup.id}>
								{headerGroup.headers.map((header) => {
									return (
										<TableHead key={header.id}>
											{header.isPlaceholder
												? null
												: flexRender(
														header.column.columnDef.header,
														header.getContext()
												  )}
										</TableHead>
									)
								})}
							</TableRow>
						))}
					</TableHeader>
					<TableBody>
						{table.getRowModel().rows?.length ? (
							table.getRowModel().rows.map((row, i, rows) => {
								const label = groupLabel?.(row.original)
								const showLabel =
									!!label && (i === 0 || groupLabel?.(rows[i - 1].original) !== label)
								return (
									<React.Fragment key={row.id}>
										{showLabel && (
											<TableRow className='hover:bg-transparent'>
												<TableCell
													colSpan={row.getVisibleCells().length}
													className='bg-muted/40 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground'
												>
													{label}
												</TableCell>
											</TableRow>
										)}
										<TableRow data-state={row.getIsSelected() && 'selected'}>
											{row.getVisibleCells().map((cell) => (
												<TableCell key={cell.id}>
													{flexRender(
														cell.column.columnDef.cell,
														cell.getContext()
													)}
												</TableCell>
											))}
										</TableRow>
										{row.getIsExpanded() && renderExpanded && (
											<TableRow className='hover:bg-transparent'>
												<TableCell
													colSpan={row.getVisibleCells().length}
													className='bg-muted/20 p-0'
												>
													{renderExpanded(row.original)}
												</TableCell>
											</TableRow>
										)}
									</React.Fragment>
								)
							})
						) : (
							<TableRow>
								<TableCell
									colSpan={columns.length}
									className='h-24 text-center'
								>
									No results.
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</div>
			<div className='flex items-center justify-end space-x-2 py-4'>
				<Button
					variant='outline'
					size='sm'
					onClick={() => table.previousPage()}
					disabled={!table.getCanPreviousPage()}
				>
					Previous
				</Button>
				<Button
					variant='outline'
					size='sm'
					onClick={() => table.nextPage()}
					disabled={!table.getCanNextPage()}
				>
					Next
				</Button>
			</div>
		</div>
	)
}
